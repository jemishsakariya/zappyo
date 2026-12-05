/** The authentication events of kyp/backend/security.md section 8 reach the audit log. */
import { dataOf, TotpEnrolmentSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { createTotpSecret, generateTotpCode } from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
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

const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
};
const WRONG_PASSWORD = 'not-the-password-123';

async function auditApp(): Promise<TestApp & { clock: ReturnType<typeof createManualClock> }> {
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
    headers: { ...ADMIN_ORIGIN_HEADER, 'user-agent': 'AuditTest/1.0' },
    payload: { email, password },
  });
}

function tokenFrom(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
}

function post(testApp: TestApp, url: string, token: string, payload?: object) {
  return testApp.app.inject({
    method: 'POST',
    url,
    headers: { ...adminWriteHeaders(token), 'user-agent': 'AuditTest/1.0' },
    cookies: { [ADMIN_COOKIE]: token },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function actionsOf(adminUserId: string): Promise<string[]> {
  const rows = await database.client.auditLog.findMany({
    where: { adminUserId },
    orderBy: { id: 'asc' },
  });
  return rows.map((row) => row.action);
}

describe('authentication audit events', () => {
  it('records a full sign-in, a wrong code and a sign-out, with the request facts', async () => {
    const testApp = await auditApp();
    const secret = createTotpSecret();
    const admin = await createAdminUser(database.client, {
      totpSecretEncrypted: encryptForTest(secret),
    });

    const token = tokenFrom(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));
    expect(
      (await post(testApp, '/v1/admin/auth/totp/verify', token, { code: '000000' })).statusCode,
    ).toBe(401);
    const verified = await post(testApp, '/v1/admin/auth/totp/verify', token, {
      code: generateTotpCode(secret, testApp.clock.now()),
    });
    expect(verified.statusCode).toBe(200);
    const fullToken = tokenFrom(verified);
    expect((await post(testApp, '/v1/admin/auth/logout', fullToken)).statusCode).toBe(204);

    expect(await actionsOf(admin.id)).toEqual([
      'auth.two_factor.failed',
      'auth.login.succeeded',
      'auth.logout',
    ]);
    const signIn = await database.client.auditLog.findFirstOrThrow({
      where: { adminUserId: admin.id, action: 'auth.login.succeeded' },
    });
    expect(signIn).toMatchObject({
      entityType: 'admin_user',
      entityId: admin.id,
      details: { method: 'totp' },
      userAgent: 'AuditTest/1.0',
    });
    expect(signIn.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(signIn.requestId).not.toBeNull();
    await testApp.close();
  });

  it('records failed sign-ins with the reason but never the typed email or password', async () => {
    const testApp = await auditApp();
    const admin = await createAdminUser(database.client);

    await login(testApp, admin.email, WRONG_PASSWORD);
    await login(testApp, 'nobody-here@zappyo.test', WRONG_PASSWORD);

    const failures = await database.client.auditLog.findMany({
      where: { action: 'auth.login.failed' },
      orderBy: { id: 'asc' },
    });
    expect(failures.map((row) => [row.adminUserId, row.details])).toEqual([
      [admin.id, { reason: 'wrong-password' }],
      [null, { reason: 'unknown-email' }],
    ]);
    const stored = JSON.stringify(failures);
    expect(stored).not.toContain('nobody-here');
    expect(stored).not.toContain(WRONG_PASSWORD);
    await testApp.close();
  });

  it('records a lockout', async () => {
    const testApp = await auditApp();
    const admin = await createAdminUser(database.client);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login(testApp, admin.email, WRONG_PASSWORD);
    }
    await login(testApp, admin.email, TEST_ADMIN_PASSWORD);

    const actions = await actionsOf(admin.id);
    expect(actions.filter((action) => action === 'auth.account.locked')).toHaveLength(1);
    const lastFailure = await database.client.auditLog.findFirstOrThrow({
      where: { adminUserId: admin.id, action: 'auth.login.failed' },
      orderBy: { id: 'desc' },
    });
    expect(lastFailure.details).toEqual({ reason: 'locked' });
    await testApp.close();
  });

  it('records a password-only sign-in, turning two-factor on, new recovery codes and turning it off', async () => {
    const testApp = await auditApp();
    const admin = await createAdminUser(database.client);

    const token = tokenFrom(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));
    const enrolment = await post(testApp, '/v1/admin/auth/totp/enrol', token);
    const { secret } = dataOf(TotpEnrolmentSchema).parse(enrolment.json()).data;
    const confirmed = await post(testApp, '/v1/admin/auth/totp/confirm', token, {
      code: generateTotpCode(secret, testApp.clock.now()),
    });
    expect(confirmed.statusCode).toBe(200);
    const regenerated = await post(testApp, '/v1/admin/auth/recovery-codes/regenerate', token, {
      password: TEST_ADMIN_PASSWORD,
    });
    expect(regenerated.statusCode).toBe(200);
    const disabled = await post(testApp, '/v1/admin/auth/totp/disable', token, {
      password: TEST_ADMIN_PASSWORD,
    });
    expect(disabled.statusCode).toBe(204);

    expect(await actionsOf(admin.id)).toEqual([
      'auth.login.succeeded',
      'auth.two_factor.enrolled',
      'auth.recovery_codes.regenerated',
      'auth.two_factor.disabled',
    ]);
    const signIn = await database.client.auditLog.findFirstOrThrow({
      where: { adminUserId: admin.id, action: 'auth.login.succeeded' },
    });
    expect(signIn.details).toEqual({ method: 'password' });
    const enrolled = await database.client.auditLog.findFirstOrThrow({
      where: { adminUserId: admin.id, action: 'auth.two_factor.enrolled' },
    });
    expect(enrolled.summary).toBe('Turned on two-factor');
    const stored = JSON.stringify(await database.client.auditLog.findMany());
    expect(stored).not.toContain(secret);
    await testApp.close();
  });
});
