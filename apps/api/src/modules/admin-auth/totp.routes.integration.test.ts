import {
  AdminCurrentSessionSchema,
  dataOf,
  ErrorBodySchema,
  RecoveryCodesSchema,
  TotpEnrolmentSchema,
  TwoFactorStatusSchema,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { createTotpSecret, generateTotpCode, hashRecoveryCode } from '#src/common/crypto/index.js';
import { createManualClock } from '#src/common/time/clock.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN_HEADER,
  adminWriteHeaders,
} from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createAdminUser, TEST_ADMIN_PASSWORD } from '#test/helpers/factories/index.js';
import { loginAsAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { encryptForTest } from '#test/helpers/test-secrets.js';

const database = useTestDatabase();
const redis = useTestRedis();

const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
};
const SessionBody = dataOf(AdminCurrentSessionSchema);
const EnrolmentBody = dataOf(TotpEnrolmentSchema);
const CodesBody = dataOf(RecoveryCodesSchema);
const StatusBody = dataOf(TwoFactorStatusSchema);

type Clocked = TestApp & { clock: ReturnType<typeof createManualClock> };

async function appAt(): Promise<Clocked> {
  const clock = createManualClock(new Date('2026-12-05T10:00:10Z'));
  const testApp = await buildTestApp({
    database: database.client,
    redis,
    rateLimits: LIMITS,
    clock,
  });
  return { ...testApp, clock };
}

function tokenFrom(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
}

async function signIn(testApp: TestApp, email: string): Promise<string> {
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/login',
    headers: ADMIN_ORIGIN_HEADER,
    payload: { email, password: TEST_ADMIN_PASSWORD },
  });
  return tokenFrom(response);
}

function post(testApp: TestApp, url: string, token: string, payload?: object) {
  return testApp.app.inject({
    method: 'POST',
    url,
    headers: adminWriteHeaders(token),
    cookies: { [ADMIN_COOKIE]: token },
    ...(payload === undefined ? {} : { payload }),
  });
}

function getStatus(testApp: TestApp, token: string) {
  return testApp.app.inject({ url: '/v1/admin/auth/totp', cookies: { [ADMIN_COOKIE]: token } });
}

async function sessionState(testApp: TestApp, token: string): Promise<string | number> {
  const response = await testApp.app.inject({
    url: '/v1/admin/auth/session',
    cookies: { [ADMIN_COOKIE]: token },
  });
  return response.statusCode === 200
    ? SessionBody.parse(response.json()).data.state
    : response.statusCode;
}

/** An admin who has already set up two-factor with `secret`. */
async function enrolledAdmin(secret: string): Promise<{ id: string; email: string }> {
  return createAdminUser(database.client, { totpSecretEncrypted: encryptForTest(secret) });
}

/** Two-factor on for an existing admin, with one recovery code. */
async function turnOnTwoFactor(adminUserId: string, secret: string): Promise<void> {
  await database.client.adminUser.update({
    where: { id: adminUserId },
    data: { totpSecretEncrypted: encryptForTest(secret), totpEnrolledAt: new Date() },
  });
  await database.client.adminRecoveryCode.create({
    data: { adminUserId, codeHash: hashRecoveryCode('aaaaa-aaaaa') },
  });
}

describe('turning two-factor on', () => {
  it('is off for a new admin; confirming a first code turns it on, returns ten recovery codes and ends the other sessions', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const token = await signIn(testApp, admin.email);
    const otherToken = await signIn(testApp, admin.email);
    expect(await sessionState(testApp, token)).toBe('ACTIVE');
    expect(StatusBody.parse((await getStatus(testApp, token)).json()).data).toEqual({
      isEnabled: false,
      enabledAt: null,
      recoveryCodesLeft: 0,
    });

    const enrol = await post(testApp, '/v1/admin/auth/totp/enrol', token);
    const { secret, otpauthUrl } = EnrolmentBody.parse(enrol.json()).data;
    const confirm = await post(testApp, '/v1/admin/auth/totp/confirm', token, {
      code: generateTotpCode(secret, testApp.clock.now()),
    });

    expect(enrol.statusCode).toBe(200);
    expect(otpauthUrl).toContain(`secret=${secret}`);
    expect(confirm.statusCode).toBe(200);
    const { recoveryCodes } = CodesBody.parse(confirm.json()).data;
    expect(recoveryCodes).toHaveLength(10);
    // This session stays as it is; the one opened without the code ends.
    expect(tokenFrom(confirm)).toBe('');
    expect(await sessionState(testApp, token)).toBe('ACTIVE');
    expect(await sessionState(testApp, otherToken)).toBe(401);
    expect(StatusBody.parse((await getStatus(testApp, token)).json()).data).toEqual({
      isEnabled: true,
      enabledAt: testApp.clock.now().toISOString(),
      recoveryCodesLeft: 10,
    });

    const row = await database.client.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      include: { recoveryCodes: true },
    });
    expect(row.totpPendingSecretEncrypted).toBeNull();
    expect(row.totpSecretEncrypted).not.toContain(secret);
    expect(row.recoveryCodes.map((code) => code.codeHash).toSorted()).toEqual(
      recoveryCodes.map(hashRecoveryCode).toSorted(),
    );
    expect(await sessionState(testApp, await signIn(testApp, admin.email))).toBe('PENDING_TOTP');
    await testApp.close();
  });

  it('refuses a wrong first code and leaves two-factor off', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const token = await signIn(testApp, admin.email);
    const { secret } = EnrolmentBody.parse(
      (await post(testApp, '/v1/admin/auth/totp/enrol', token)).json(),
    ).data;
    const goodCode = generateTotpCode(secret, testApp.clock.now());
    const wrongCode = String((Number(goodCode) + 1) % 1_000_000).padStart(6, '0');

    const response = await post(testApp, '/v1/admin/auth/totp/confirm', token, { code: wrongCode });

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('INVALID_CREDENTIALS');
    expect(StatusBody.parse((await getStatus(testApp, token)).json()).data.isEnabled).toBe(false);
    expect(await sessionState(testApp, await signIn(testApp, admin.email))).toBe('ACTIVE');
    await testApp.close();
  });

  it('does not let a session that must type its code set up a new secret instead', async () => {
    const testApp = await appAt();
    const admin = await enrolledAdmin(createTotpSecret());
    const token = await signIn(testApp, admin.email);

    const response = await post(testApp, '/v1/admin/auth/totp/enrol', token);

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('TOTP_REQUIRED');
    await testApp.close();
  });

  it("re-enrolling from a full session ends the admin's other sessions", async () => {
    const testApp = await appAt();
    const signedIn = await loginAsAdmin(database.client, { now: testApp.clock.now() });
    const other = await loginAsAdmin(database.client, { now: testApp.clock.now() });
    // Give the second session to the same admin.
    await database.client.adminSession.update({
      where: { id: other.sessionId },
      data: { adminUserId: signedIn.adminUserId },
    });
    const { secret } = EnrolmentBody.parse(
      (await post(testApp, '/v1/admin/auth/totp/enrol', signedIn.token)).json(),
    ).data;

    const confirm = await post(testApp, '/v1/admin/auth/totp/confirm', signedIn.token, {
      code: generateTotpCode(secret, testApp.clock.now()),
    });

    expect(confirm.statusCode).toBe(200);
    expect(await sessionState(testApp, signedIn.token)).toBe('ACTIVE');
    expect(await sessionState(testApp, other.token)).toBe(401);
    await testApp.close();
  });
});

describe('two-factor verification', () => {
  it('accepts a valid code, makes the session full and changes the token', async () => {
    const testApp = await appAt();
    const secret = createTotpSecret();
    const admin = await enrolledAdmin(secret);
    const pendingToken = await signIn(testApp, admin.email);
    expect(await sessionState(testApp, pendingToken)).toBe('PENDING_TOTP');

    const response = await post(testApp, '/v1/admin/auth/totp/verify', pendingToken, {
      code: generateTotpCode(secret, testApp.clock.now()),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { method: 'TOTP', recoveryCodesLeft: 0 } });
    const fullToken = tokenFrom(response);
    expect(fullToken).not.toBe(pendingToken);
    expect(await sessionState(testApp, pendingToken)).toBe(401);
    expect(await sessionState(testApp, fullToken)).toBe('ACTIVE');
    await testApp.close();
  });

  it('refuses the same code twice', async () => {
    const testApp = await appAt();
    const secret = createTotpSecret();
    const admin = await enrolledAdmin(secret);
    const code = generateTotpCode(secret, testApp.clock.now());
    const first = await signIn(testApp, admin.email);
    const second = await signIn(testApp, admin.email);

    const accepted = await post(testApp, '/v1/admin/auth/totp/verify', first, { code });
    const replayed = await post(testApp, '/v1/admin/auth/totp/verify', second, { code });

    expect(accepted.statusCode).toBe(200);
    expect(replayed.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(replayed.json()).error.code).toBe('INVALID_CREDENTIALS');
    await testApp.close();
  });

  it('accepts a recovery code once and says how many are left', async () => {
    const testApp = await appAt();
    const admin = await enrolledAdmin(createTotpSecret());
    await database.client.adminRecoveryCode.createMany({
      data: ['k7m2q-9xw4p', 'a2b3c-d4e5f', 'g6h7j-k8m9n'].map((code) => ({
        adminUserId: admin.id,
        codeHash: hashRecoveryCode(code),
      })),
    });

    const first = await post(
      testApp,
      '/v1/admin/auth/totp/verify',
      await signIn(testApp, admin.email),
      {
        code: 'K7M2Q-9XW4P',
      },
    );
    const second = await post(
      testApp,
      '/v1/admin/auth/totp/verify',
      await signIn(testApp, admin.email),
      {
        code: 'k7m2q-9xw4p',
      },
    );

    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ data: { method: 'RECOVERY_CODE', recoveryCodesLeft: 2 } });
    expect(second.statusCode).toBe(401);
    await testApp.close();
  });

  it('answers 401 TOTP_REQUIRED on other admin routes until the code is verified', async () => {
    const testApp = await appAt();
    const admin = await enrolledAdmin(createTotpSecret());
    const token = await signIn(testApp, admin.email);

    const response = await testApp.app.inject({
      url: '/v1/admin/auth/sessions',
      cookies: { [ADMIN_COOKIE]: token },
    });

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('TOTP_REQUIRED');
    await testApp.close();
  });
});

describe('recovery code regeneration', () => {
  it('needs the password, then replaces every recovery code', async () => {
    const testApp = await appAt();
    const signedIn = await loginAsAdmin(database.client, { now: testApp.clock.now() });
    await turnOnTwoFactor(signedIn.adminUserId, createTotpSecret());

    const wrong = await post(testApp, '/v1/admin/auth/recovery-codes/regenerate', signedIn.token, {
      password: 'nope',
    });
    const right = await post(testApp, '/v1/admin/auth/recovery-codes/regenerate', signedIn.token, {
      password: TEST_ADMIN_PASSWORD,
    });

    expect(wrong.statusCode).toBe(401);
    expect(right.statusCode).toBe(200);
    const { recoveryCodes } = CodesBody.parse(right.json()).data;
    const stored = await database.client.adminRecoveryCode.findMany({
      where: { adminUserId: signedIn.adminUserId },
    });
    expect(stored.map((code) => code.codeHash).toSorted()).toEqual(
      recoveryCodes.map(hashRecoveryCode).toSorted(),
    );
    await testApp.close();
  });

  it('is refused while two-factor is off', async () => {
    const testApp = await appAt();
    const signedIn = await loginAsAdmin(database.client, { now: testApp.clock.now() });

    const response = await post(
      testApp,
      '/v1/admin/auth/recovery-codes/regenerate',
      signedIn.token,
      {
        password: TEST_ADMIN_PASSWORD,
      },
    );

    expect(response.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('INVALID_STATE_TRANSITION');
    await testApp.close();
  });
});

describe('turning two-factor off', () => {
  it('needs the password, then forgets the secret and the recovery codes; the next sign-in needs no code', async () => {
    const testApp = await appAt();
    const signedIn = await loginAsAdmin(database.client, { now: testApp.clock.now() });
    await turnOnTwoFactor(signedIn.adminUserId, createTotpSecret());
    expect(await sessionState(testApp, await signIn(testApp, signedIn.email))).toBe('PENDING_TOTP');

    const wrong = await post(testApp, '/v1/admin/auth/totp/disable', signedIn.token, {
      password: 'not-the-password-123',
    });
    expect(wrong.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(wrong.json()).error.code).toBe('INVALID_CREDENTIALS');
    expect(StatusBody.parse((await getStatus(testApp, signedIn.token)).json()).data.isEnabled).toBe(
      true,
    );

    const right = await post(testApp, '/v1/admin/auth/totp/disable', signedIn.token, {
      password: TEST_ADMIN_PASSWORD,
    });

    expect(right.statusCode).toBe(204);
    expect(StatusBody.parse((await getStatus(testApp, signedIn.token)).json()).data).toEqual({
      isEnabled: false,
      enabledAt: null,
      recoveryCodesLeft: 0,
    });
    const row = await database.client.adminUser.findUniqueOrThrow({
      where: { id: signedIn.adminUserId },
      include: { recoveryCodes: true },
    });
    expect(row).toMatchObject({ totpSecretEncrypted: null, totpLastUsedStep: null });
    expect(row.recoveryCodes).toEqual([]);
    expect(
      await database.client.auditLog.count({ where: { action: 'auth.two_factor.disabled' } }),
    ).toBe(1);
    expect(await sessionState(testApp, await signIn(testApp, signedIn.email))).toBe('ACTIVE');
    await testApp.close();
  });

  it('is refused to a session that still has to type its code', async () => {
    const testApp = await appAt();
    const admin = await enrolledAdmin(createTotpSecret());
    const token = await signIn(testApp, admin.email);

    const response = await post(testApp, '/v1/admin/auth/totp/disable', token, {
      password: TEST_ADMIN_PASSWORD,
    });

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('TOTP_REQUIRED');
    await testApp.close();
  });
});
