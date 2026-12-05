import { dataOf, ErrorBodySchema, AdminLoginResultSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { createTotpSecret, generateTotpCode } from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock, type ManualClock } from '#src/common/time/clock.js';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN_HEADER,
  adminWriteHeaders,
} from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createAdminUser, TEST_ADMIN_PASSWORD } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { encryptForTest } from '#test/helpers/test-secrets.js';

const database = useTestDatabase();
const redis = useTestRedis();

const MINUTE_MS = 60_000;
/** The IP limit is tested elsewhere; here it must not get in the way of the account lockout. */
const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
};
const LoginBody = dataOf(AdminLoginResultSchema);

type Clocked = TestApp & { clock: ManualClock };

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

function login(testApp: TestApp, email: string, password: string) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/login',
    headers: ADMIN_ORIGIN_HEADER,
    payload: { email, password },
  });
}

async function failLogins(testApp: TestApp, email: string, times: number): Promise<void> {
  for (let attempt = 0; attempt < times; attempt += 1) {
    const response = await login(testApp, email, 'not-the-password-123');
    expect(response.statusCode).toBe(401);
  }
}

async function lockState(adminUserId: string) {
  return database.client.adminUser.findUniqueOrThrow({
    where: { id: adminUserId },
    select: { failedLoginCount: true, lockedUntil: true, lockCount: true },
  });
}

function tokenFrom(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
}

function verify(testApp: TestApp, token: string, code: string) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/totp/verify',
    headers: adminWriteHeaders(token),
    cookies: { [ADMIN_COOKIE]: token },
    payload: { code },
  });
}

describe('admin account lockout', () => {
  it('locks after five wrong passwords, refuses the right one during the lock, and unlocks after 15 minutes', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);

    await failLogins(testApp, admin.email, 5);
    expect(await lockState(admin.id)).toMatchObject({ failedLoginCount: 0, lockCount: 1 });

    const wrong = await login(testApp, admin.email, 'not-the-password-123');
    const locked = await login(testApp, admin.email, TEST_ADMIN_PASSWORD);
    expect(locked.statusCode).toBe(401);
    const { code, message } = ErrorBodySchema.parse(wrong.json()).error;
    expect(ErrorBodySchema.parse(locked.json()).error).toMatchObject({ code, message });

    testApp.clock.advance(15 * MINUTE_MS - 1_000);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    testApp.clock.advance(1_000);
    const unlocked = await login(testApp, admin.email, TEST_ADMIN_PASSWORD);
    expect(unlocked.statusCode).toBe(200);
    expect(LoginBody.parse(unlocked.json()).data.next).toBe('ENROL_TOTP');
    await testApp.close();
  });

  it('does not count attempts made during a lock', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);

    await failLogins(testApp, admin.email, 5);
    const lockedUntil = (await lockState(admin.id)).lockedUntil;
    await failLogins(testApp, admin.email, 7);
    expect(await lockState(admin.id)).toEqual({ failedLoginCount: 0, lockCount: 1, lockedUntil });
    await testApp.close();
  });

  it('doubles the lock time when the account is locked again', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);

    await failLogins(testApp, admin.email, 5);
    testApp.clock.advance(15 * MINUTE_MS);
    await failLogins(testApp, admin.email, 5);
    expect(await lockState(admin.id)).toMatchObject({ lockCount: 2 });

    testApp.clock.advance(15 * MINUTE_MS);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    testApp.clock.advance(15 * MINUTE_MS);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(200);
    await testApp.close();
  });

  it('keeps the lock after Redis loses all its keys', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);

    await failLogins(testApp, admin.email, 5);
    expect((await redis.client.keys(redis.keys.key('rl', '*'))).length).toBeGreaterThan(0);
    await redis.flush();

    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    await testApp.close();
  });

  it('counts wrong two-factor codes toward the same lock', async () => {
    const testApp = await appAt();
    const secret = createTotpSecret();
    const admin = await createAdminUser(database.client, {
      totpSecretEncrypted: encryptForTest(secret),
    });

    await failLogins(testApp, admin.email, 2);
    const token = tokenFrom(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await verify(testApp, token, '000000')).statusCode).toBe(401);
    }
    expect(await lockState(admin.id)).toMatchObject({ lockCount: 1 });

    // The right code is refused during the lock, with the answer of a wrong one.
    const refused = await verify(testApp, token, generateTotpCode(secret, testApp.clock.now()));
    expect(refused.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('INVALID_CREDENTIALS');
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    await testApp.close();
  });

  it('starts the count again after a full sign-in', async () => {
    const testApp = await appAt();
    const secret = createTotpSecret();
    const admin = await createAdminUser(database.client, {
      totpSecretEncrypted: encryptForTest(secret),
    });

    await failLogins(testApp, admin.email, 4);
    const token = tokenFrom(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));
    const verified = await verify(testApp, token, generateTotpCode(secret, testApp.clock.now()));
    expect(verified.statusCode).toBe(200);
    expect(await lockState(admin.id)).toEqual({
      failedLoginCount: 0,
      lockCount: 0,
      lockedUntil: null,
    });

    await failLogins(testApp, admin.email, 4);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(200);
    await testApp.close();
  });

  it('uses the policy numbers it is given', async () => {
    const clock = createManualClock(new Date('2026-12-05T10:00:10Z'));
    const testApp = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: LIMITS,
      clock,
      lockoutPolicy: { maxFailures: 2, firstLockMs: MINUTE_MS, maxLockMs: MINUTE_MS },
    });
    const admin = await createAdminUser(database.client);

    await failLogins(testApp, admin.email, 2);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    clock.advance(MINUTE_MS);
    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(200);
    expect(
      testApp.logLines.some(
        (line) => line['msg'] === 'admin account locked after too many wrong attempts',
      ),
    ).toBe(true);
    await testApp.close();
  });
});
