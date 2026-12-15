import {
  AdminLoginResultSchema,
  dataOf,
  ErrorBodySchema,
  ForgotPasswordResultSchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { sha256Hex } from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS, type RateLimitRules } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN_HEADER,
  adminWriteHeaders,
} from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminSession,
  createAdminUser,
  TEST_ADMIN_PASSWORD,
} from '#test/helpers/factories/index.js';
import { loginAsAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { encryptForTest } from '#test/helpers/test-secrets.js';

const database = useTestDatabase();
const redis = useTestRedis();

const NEW_PASSWORD = 'a brand new password for zappyo';
const MINUTE_MS = 60_000;

/** The per-IP limits are tested elsewhere; here they must not get in the way. */
const ROOMY_LIMITS: RateLimitRules = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
  'password-reset': { limit: 1_000, windowSeconds: 3_600, failClosed: true },
};

const ForgotBody = dataOf(ForgotPasswordResultSchema);
const LoginBody = dataOf(AdminLoginResultSchema);

function appWith(options: Parameters<typeof buildTestApp>[0] = {}): Promise<TestApp> {
  return buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS, ...options });
}

function forgot(testApp: TestApp, email: string, remoteAddress = '203.0.113.10') {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/password/forgot',
    headers: ADMIN_ORIGIN_HEADER,
    remoteAddress,
    payload: { email },
  });
}

function reset(testApp: TestApp, token: string, password = NEW_PASSWORD) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/password/reset',
    headers: ADMIN_ORIGIN_HEADER,
    payload: { token, password },
  });
}

function login(testApp: TestApp, email: string, password: string) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/login',
    headers: ADMIN_ORIGIN_HEADER,
    payload: { email, password },
  });
}

function sessionStatus(testApp: TestApp, token: string): Promise<number> {
  return testApp.app
    .inject({
      method: 'GET',
      url: '/v1/admin/auth/session',
      cookies: { [ADMIN_COOKIE]: token },
    })
    .then((response) => response.statusCode);
}

function errorOf(response: { json(): unknown }) {
  const { code, message } = ErrorBodySchema.parse(response.json()).error;
  return { code, message };
}

/** The token in the link of the email at `index`. */
function tokenFromEmail(testApp: TestApp, index = 0): string {
  const email = testApp.emails[index];
  if (email === undefined) {
    throw new Error('No email was queued.');
  }
  if (email.template !== 'admin-invite' && email.template !== 'admin-password-reset') {
    throw new Error(`Unexpected email: ${email.template}`);
  }
  const link =
    email.template === 'admin-invite' ? email.variables.inviteUrl : email.variables.resetUrl;
  return new URL(link).searchParams.get('token') ?? '';
}

describe('POST /v1/admin/auth/password/forgot', () => {
  it('gives the same answer for an unknown, invited, disabled and active account, and emails only the active one', async () => {
    const testApp = await appWith();
    const active = await createAdminUser(database.client, { displayName: 'Rae' });
    const invited = await createAdminUser(database.client, { password: null });
    const disabled = await createAdminUser(database.client, { isActive: false });

    const answers = [];
    for (const email of ['nobody@example.com', invited.email, disabled.email, active.email]) {
      const response = await forgot(testApp, email);
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      answers.push(ForgotBody.parse(response.json()));
    }
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);

    expect(testApp.emails).toHaveLength(1);
    const [email] = testApp.emails;
    const token = tokenFromEmail(testApp);
    const stored = await database.client.adminAuthToken.findUniqueOrThrow({
      where: { tokenHash: sha256Hex(token) },
    });
    expect(stored).toMatchObject({
      adminUserId: active.id,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
    });
    expect(stored.expiresAt.getTime() - stored.createdAt.getTime()).toBeLessThanOrEqual(
      30 * MINUTE_MS + 1_000,
    );
    expect(email).toMatchObject({
      template: 'admin-password-reset',
      to: active.email,
      dedupeKey: `admin-password-reset:${stored.id}`,
      variables: { displayName: 'Rae' },
    });
    const link = new URL(
      email?.template === 'admin-password-reset' ? email.variables.resetUrl : '',
    );
    expect(link.origin + link.pathname).toBe('https://admin.zappyo.test/reset-password');
    expect(JSON.stringify(testApp.logLines)).not.toContain(token);
    await testApp.close();
  });

  it('keeps only the newest link working', async () => {
    const testApp = await appWith();
    const admin = await createAdminUser(database.client);
    await forgot(testApp, admin.email);
    await forgot(testApp, admin.email);
    expect(testApp.emails).toHaveLength(2);

    expect(errorOf(await reset(testApp, tokenFromEmail(testApp, 0))).code).toBe('INVALID_TOKEN');
    expect((await reset(testApp, tokenFromEmail(testApp, 1))).statusCode).toBe(204);
    await testApp.close();
  });

  it('limits requests per email, even from many addresses', async () => {
    const testApp = await appWith({
      rateLimits: {
        ...ROOMY_LIMITS,
        'password-reset': { limit: 3, windowSeconds: 3_600, failClosed: true },
      },
    });
    const admin = await createAdminUser(database.client);
    for (const address of ['203.0.113.1', '203.0.113.2', '203.0.113.3']) {
      expect((await forgot(testApp, admin.email, address)).statusCode).toBe(200);
    }
    const fourth = await forgot(testApp, admin.email, '203.0.113.4');
    expect(fourth.statusCode).toBe(429);
    expect(errorOf(fourth).code).toBe('RATE_LIMITED');
    await testApp.close();
  });

  it('still answers the same when the email queue is down', async () => {
    const testApp = await appWith({
      emailOutbox: { send: () => Promise.reject(new Error('queue down')) },
    });
    const admin = await createAdminUser(database.client);
    const response = await forgot(testApp, admin.email);
    expect(response.statusCode).toBe(200);
    await new Promise((resolve) => setImmediate(resolve));
    expect(testApp.logLines.some((line) => line.msg === 'reset email could not be queued')).toBe(
      true,
    );
    await testApp.close();
  });
});

describe('POST /v1/admin/auth/password/reset', () => {
  it('sets the password once, ends every session, clears the lockout, and does not sign in', async () => {
    const testApp = await appWith();
    const admin = await createAdminUser(database.client, {
      totpSecretEncrypted: encryptForTest('JBSWY3DPEHPK3PXP'),
    });
    const sessions = [
      await createAdminSession(database.client, admin.id),
      await createAdminSession(database.client, admin.id, { state: 'PENDING_TOTP' }),
    ];
    await database.client.adminUser.update({
      where: { id: admin.id },
      data: {
        failedLoginCount: 3,
        lockCount: 2,
        lockedUntil: new Date(Date.now() + 60 * MINUTE_MS),
      },
    });
    await forgot(testApp, admin.email);
    const token = tokenFromEmail(testApp);

    const first = await reset(testApp, token);
    expect(first.statusCode).toBe(204);
    expect(first.cookies).toHaveLength(0);
    for (const session of sessions) {
      expect(await sessionStatus(testApp, session.token)).toBe(401);
    }
    expect(
      await database.client.adminUser.findUniqueOrThrow({
        where: { id: admin.id },
        select: { failedLoginCount: true, lockCount: true, lockedUntil: true },
      }),
    ).toEqual({ failedLoginCount: 0, lockCount: 0, lockedUntil: null });

    const second = await reset(testApp, token, 'yet another long password');
    expect(second.statusCode).toBe(400);
    expect(errorOf(second)).toEqual({
      code: 'INVALID_TOKEN',
      message: 'This link has expired or was already used. Ask for a new one.',
    });

    expect((await login(testApp, admin.email, TEST_ADMIN_PASSWORD)).statusCode).toBe(401);
    const signIn = await login(testApp, admin.email, NEW_PASSWORD);
    expect(signIn.statusCode).toBe(200);
    // A reset never skips two-factor.
    expect(LoginBody.parse(signIn.json()).data.next).toBe('VERIFY_TOTP');

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'auth.password.reset', entityId: admin.id },
    });
    expect(JSON.stringify(entry)).not.toContain(NEW_PASSWORD);
    await testApp.close();
  });

  it('refuses an expired link', async () => {
    const clock = createManualClock(new Date());
    const testApp = await appWith({ clock });
    const admin = await createAdminUser(database.client);
    await forgot(testApp, admin.email);
    clock.advance(31 * MINUTE_MS);

    const response = await reset(testApp, tokenFromEmail(testApp));
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe('INVALID_TOKEN');
    await testApp.close();
  });

  it('refuses an unknown token, a weak password, and a disabled account’s link', async () => {
    const testApp = await appWith();
    expect(errorOf(await reset(testApp, 'x'.repeat(43))).code).toBe('INVALID_TOKEN');

    const admin = await createAdminUser(database.client);
    await forgot(testApp, admin.email);
    const token = tokenFromEmail(testApp);
    const weak = await reset(testApp, token, 'aaaaaaaaaaaaaaaa');
    expect(weak.statusCode).toBe(400);
    expect(errorOf(weak).code).toBe('VALIDATION_ERROR');

    await database.client.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    expect(errorOf(await reset(testApp, token)).code).toBe('INVALID_TOKEN');
    await testApp.close();
  });

  it('lets an invited admin set a password and sign in with it (two-factor is off for a new admin)', async () => {
    const testApp = await appWith();
    const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    const roleId = (
      await database.client.role.findUniqueOrThrow({ where: { key: 'content-manager' } })
    ).id;
    const invited = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/admin-users',
      cookies: actor.cookies,
      headers: actor.writeHeaders,
      payload: { email: 'invited@example.com', displayName: 'Invited', roleIds: [roleId] },
    });
    expect(invited.statusCode).toBe(201);
    const token = tokenFromEmail(testApp);

    expect((await reset(testApp, token)).statusCode).toBe(204);
    const signIn = await login(testApp, 'invited@example.com', NEW_PASSWORD);
    expect(LoginBody.parse(signIn.json()).data.next).toBe('SIGNED_IN');
    const fullToken = signIn.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
    const session = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/auth/session',
      cookies: { [ADMIN_COOKIE]: fullToken },
    });
    expect(session.json()).toMatchObject({ data: { state: 'ACTIVE' } });

    expect(errorOf(await reset(testApp, token)).code).toBe('INVALID_TOKEN');
    expect(
      await database.client.auditLog.count({ where: { action: 'auth.invite.accepted' } }),
    ).toBe(1);
    await testApp.close();
  });
});

describe('POST /v1/admin/auth/password/change', () => {
  function change(testApp: TestApp, token: string, currentPassword: string, newPassword: string) {
    return testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/password/change',
      cookies: { [ADMIN_COOKIE]: token },
      headers: adminWriteHeaders(token),
      payload: { currentPassword, newPassword },
    });
  }

  it('changes the password, ends the other sessions and renews this session’s token', async () => {
    const testApp = await appWith();
    const signedIn = await loginAsAdmin(database.client);
    const other = await createAdminSession(database.client, signedIn.adminUserId);
    const before = await database.client.adminSession.findUniqueOrThrow({
      where: { id: signedIn.sessionId },
    });

    const response = await change(testApp, signedIn.token, TEST_ADMIN_PASSWORD, NEW_PASSWORD);
    expect(response.statusCode).toBe(204);
    const renewed = response.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
    expect(renewed).not.toBe('');
    expect(renewed).not.toBe(signedIn.token);

    expect(await sessionStatus(testApp, signedIn.token)).toBe(401);
    expect(await sessionStatus(testApp, other.token)).toBe(401);
    expect(await sessionStatus(testApp, renewed)).toBe(200);
    const after = await database.client.adminSession.findUniqueOrThrow({
      where: { id: signedIn.sessionId },
    });
    expect(after.expiresAt).toEqual(before.expiresAt);

    expect((await login(testApp, signedIn.email, NEW_PASSWORD)).statusCode).toBe(200);
    expect(
      await database.client.auditLog.count({ where: { action: 'auth.password.changed' } }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses a wrong current password and counts it toward the lockout', async () => {
    const testApp = await appWith();
    const signedIn = await loginAsAdmin(database.client);

    const response = await change(testApp, signedIn.token, 'not the password', NEW_PASSWORD);
    expect(response.statusCode).toBe(401);
    expect(errorOf(response)).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'Your current password is not right.',
    });
    const state = await database.client.adminUser.findUniqueOrThrow({
      where: { id: signedIn.adminUserId },
      select: { failedLoginCount: true },
    });
    expect(state.failedLoginCount).toBe(1);
    expect(await sessionStatus(testApp, signedIn.token)).toBe(200);
    expect(
      await database.client.auditLog.count({ where: { action: 'auth.password.change_failed' } }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses the same password and needs a full session', async () => {
    const testApp = await appWith();
    const admin = await createAdminUser(database.client, { password: NEW_PASSWORD });
    const session = await createAdminSession(database.client, admin.id);
    const same = await change(testApp, session.token, NEW_PASSWORD, NEW_PASSWORD);
    expect(same.statusCode).toBe(400);
    expect(errorOf(same)).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Choose a new password that is different from the current one.',
    });

    const pending = await createAdminSession(database.client, admin.id, { state: 'PENDING_TOTP' });
    const refused = await change(testApp, pending.token, NEW_PASSWORD, 'another long new password');
    expect(refused.statusCode).toBe(401);
    expect(errorOf(refused).code).toBe('TOTP_REQUIRED');
    await testApp.close();
  });
});
