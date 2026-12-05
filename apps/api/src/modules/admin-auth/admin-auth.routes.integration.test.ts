import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
import {
  AdminCurrentSessionSchema,
  AdminSessionSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
} from '@zappyo/validation';

const CurrentSessionBody = dataOf(AdminCurrentSessionSchema);
const SessionListBody = listOf(AdminSessionSummarySchema);
import { describe, expect, it } from 'vitest';

import { hashPassword, PASSWORD_HASH_PARAMETERS, sha256Hex } from '#src/common/crypto/index.js';
import { ADMIN_ORIGIN_HEADER, adminWriteHeaders } from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminSession,
  createAdminUser,
  TEST_ADMIN_PASSWORD,
} from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const COOKIE = '__Host-zappyo_admin';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Many sign-ins from one test address: the login bucket is tested in the rate-limit tests. */
const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
};

async function appAt(
  start = new Date('2026-12-05T10:00:00Z'),
): Promise<TestApp & { clock: ReturnType<typeof createManualClock> }> {
  const clock = createManualClock(start);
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

function getSession(testApp: TestApp, token: string) {
  return testApp.app.inject({ url: '/v1/admin/auth/session', cookies: { [COOKIE]: token } });
}

function cookieToken(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((cookie) => cookie.name === COOKIE)?.value ?? '';
}

describe('POST /v1/admin/auth/login', () => {
  it('accepts the right password, sets a __Host- cookie and signs in an admin without two-factor at once', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client, { email: 'Login.Right@Example.com' });

    const response = await login(testApp, 'login.right@example.com', TEST_ADMIN_PASSWORD);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { next: 'SIGNED_IN' } });
    const setCookie = String(response.headers['set-cookie']);
    expect(setCookie).toMatch(/^__Host-zappyo_admin=[\w-]{43};/);
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).not.toContain('Domain');
    const session = await getSession(testApp, cookieToken(response));
    expect(CurrentSessionBody.parse(session.json()).data).toMatchObject({
      admin: { id: admin.id, email: 'login.right@example.com' },
      state: 'ACTIVE',
    });
    const row = await database.client.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    expect(row.lastLoginAt).not.toBeNull();
    await testApp.close();
  });

  it('asks an enrolled admin for the two-factor code', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client, { totpSecretEncrypted: 'v:n:c:t' });

    const response = await login(testApp, admin.email, TEST_ADMIN_PASSWORD);

    expect(response.json()).toEqual({ data: { next: 'VERIFY_TOTP' } });
    await testApp.close();
  });

  it('gives the same answer for a wrong password, an unknown email, a disabled and an invited admin', async () => {
    const testApp = await appAt();
    const active = await createAdminUser(database.client);
    const disabled = await createAdminUser(database.client, { isActive: false });
    const invited = await createAdminUser(database.client, { password: null });

    const responses = await Promise.all([
      login(testApp, active.email, 'wrong password'),
      login(testApp, 'nobody@example.com', TEST_ADMIN_PASSWORD),
      login(testApp, disabled.email, TEST_ADMIN_PASSWORD),
      login(testApp, invited.email, TEST_ADMIN_PASSWORD),
    ]);

    for (const response of responses) {
      expect(response.statusCode).toBe(401);
      expect(response.headers['set-cookie']).toBeUndefined();
      const { error } = ErrorBodySchema.parse(response.json());
      expect({ code: error.code, message: error.message }).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'The email or password is not right.',
      });
    }
    await testApp.close();
  });

  it('stores only hashes: the raw token is nowhere in the session row', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);

    const token = cookieToken(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));

    const row = await database.client.adminSession.findFirstOrThrow({
      where: { adminUserId: admin.id },
    });
    expect(row.tokenHash).toBe(sha256Hex(token));
    expect(JSON.stringify(row)).not.toContain(token);
    await testApp.close();
  });

  it('re-hashes a password stored with older parameters', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const oldHash = await hashPassword(TEST_ADMIN_PASSWORD, {
      ...PASSWORD_HASH_PARAMETERS,
      timeCost: 1,
    });
    await database.client.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash: oldHash },
    });

    await login(testApp, admin.email, TEST_ADMIN_PASSWORD);

    const row = await database.client.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    expect(row.passwordHash).toMatch(/\$m=19456,t=2,p=1\$/);
    await testApp.close();
  });
});

describe('GET /v1/admin/auth/session', () => {
  it('answers 401 UNAUTHENTICATED without a cookie or with an unknown token', async () => {
    const testApp = await appAt();

    const none = await testApp.app.inject({ url: '/v1/admin/auth/session' });
    const unknown = await getSession(testApp, 'x'.repeat(43));

    for (const response of [none, unknown]) {
      expect(response.statusCode).toBe(401);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('UNAUTHENTICATED');
    }
    await testApp.close();
  });

  it('returns roles, permissions and a CSRF token for a full session', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client, { roleKeys: ['analytics-viewer'] });
    const session = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });

    const response = await getSession(testApp, session.token);

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(CurrentSessionBody.parse(response.json()).data).toMatchObject({
      state: 'ACTIVE',
      roles: [{ key: 'analytics-viewer', name: 'Analytics Viewer' }],
      permissions: ['ads.view', 'analytics.view', 'dashboard.view', 'games.view'],
      csrfToken: session.csrfToken,
      // Two hours, the admin default (auth-and-permissions.md section 3).
      idleTimeoutSeconds: 7200,
    });
    await testApp.close();
  });

  it('works from PostgreSQL alone when Redis is down', async () => {
    const clock = createManualClock(new Date('2026-12-05T10:00:00Z'));
    // No `redis` option: the app gets a Redis client that cannot connect.
    const testApp = await buildTestApp({ database: database.client, clock });
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, { now: clock.now() });

    const response = await getSession(testApp, session.token);

    expect(response.statusCode).toBe(200);
    await testApp.close();
  });
});

describe('session lifetime', () => {
  it('ends a full session after 2 hours without a request', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });
    expect((await getSession(testApp, session.token)).statusCode).toBe(200);

    testApp.clock.advance(2 * HOUR - MINUTE);
    expect((await getSession(testApp, session.token)).statusCode).toBe(200);
    testApp.clock.advance(2 * HOUR + MINUTE);

    expect((await getSession(testApp, session.token)).statusCode).toBe(401);
    await testApp.close();
  });

  it('ends a full session 12 hours after it started, even when it is used every hour', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });

    const statuses: number[] = [];
    for (let hour = 1; hour <= 12; hour += 1) {
      testApp.clock.advance(HOUR);
      statuses.push((await getSession(testApp, session.token)).statusCode);
    }

    expect(statuses.slice(0, 11).every((status) => status === 200)).toBe(true);
    expect(statuses[11]).toBe(401);
    await testApp.close();
  });

  it('ends a session waiting for two-factor after 10 minutes', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client, { totpSecretEncrypted: 'v:n:c:t' });
    const token = cookieToken(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));

    testApp.clock.advance(10 * MINUTE);

    expect((await getSession(testApp, token)).statusCode).toBe(401);
    await testApp.close();
  });
});

describe('ending sessions', () => {
  it('logout ends the session at once and clears the cookie', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const token = cookieToken(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));
    expect((await getSession(testApp, token)).statusCode).toBe(200); // now cached in Redis

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/logout',
      headers: adminWriteHeaders(token),
      cookies: { [COOKIE]: token },
    });

    expect(response.statusCode).toBe(204);
    expect(String(response.headers['set-cookie'])).toMatch(/^__Host-zappyo_admin=;/);
    expect((await getSession(testApp, token)).statusCode).toBe(401);
    await testApp.close();
  });

  it('lists my open sessions and ends another one of them at once', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const current = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });
    const other = await createAdminSession(database.client, admin.id, { now: testApp.clock.now() });
    expect((await getSession(testApp, other.token)).statusCode).toBe(200); // cached

    const list = await testApp.app.inject({
      url: '/v1/admin/auth/sessions',
      cookies: { [COOKIE]: current.token },
    });
    const ended = await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/admin/auth/sessions/${other.id}`,
      headers: adminWriteHeaders(current.token),
      cookies: { [COOKIE]: current.token },
    });

    expect(list.statusCode).toBe(200);
    const items = SessionListBody.parse(list.json()).data;
    expect(items).toHaveLength(2);
    expect(items).toContainEqual(expect.objectContaining({ id: current.id, isCurrent: true }));
    expect(ended.statusCode).toBe(204);
    expect((await getSession(testApp, other.token)).statusCode).toBe(401);
    expect((await getSession(testApp, current.token)).statusCode).toBe(200);
    await testApp.close();
  });

  it("answers 404 for another admin's session", async () => {
    const testApp = await appAt();
    const me = await createAdminUser(database.client);
    const someoneElse = await createAdminUser(database.client);
    const mine = await createAdminSession(database.client, me.id, { now: testApp.clock.now() });
    const theirs = await createAdminSession(database.client, someoneElse.id, {
      now: testApp.clock.now(),
    });

    const response = await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/admin/auth/sessions/${theirs.id}`,
      headers: adminWriteHeaders(mine.token),
      cookies: { [COOKIE]: mine.token },
    });

    expect(response.statusCode).toBe(404);
    expect((await getSession(testApp, theirs.token)).statusCode).toBe(200);
    await testApp.close();
  });

  it('refuses a session of a disabled admin', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });

    await database.client.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });

    // Not cached yet, so the database answers at once. Disabling also clears the cache (P1-BE-18).
    expect((await getSession(testApp, session.token)).statusCode).toBe(401);
    await testApp.close();
  });
});

describe('My account: other sessions and my name', () => {
  it('ends every other session of mine at once and keeps this one', async () => {
    const testApp = await appAt();
    const me = await createAdminUser(database.client);
    const someoneElse = await createAdminUser(database.client);
    const now = testApp.clock.now();
    const current = await createAdminSession(database.client, me.id, { now });
    const phone = await createAdminSession(database.client, me.id, { now });
    const laptop = await createAdminSession(database.client, me.id, { now });
    const theirs = await createAdminSession(database.client, someoneElse.id, { now });
    expect((await getSession(testApp, phone.token)).statusCode).toBe(200); // cached

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/sessions/end-others',
      headers: adminWriteHeaders(current.token),
      cookies: { [COOKIE]: current.token },
    });

    expect(response.statusCode).toBe(204);
    expect((await getSession(testApp, phone.token)).statusCode).toBe(401);
    expect((await getSession(testApp, laptop.token)).statusCode).toBe(401);
    expect((await getSession(testApp, current.token)).statusCode).toBe(200);
    expect((await getSession(testApp, theirs.token)).statusCode).toBe(200);
    const audit = await database.client.auditLog.findFirst({
      where: { action: 'auth.session.others_ended', adminUserId: me.id },
    });
    expect(audit).not.toBeNull();
    await testApp.close();
  });

  it('changes my name; my other sessions show it at once and the change is audited', async () => {
    const testApp = await appAt();
    const me = await createAdminUser(database.client, { displayName: 'Old Name' });
    const now = testApp.clock.now();
    const current = await createAdminSession(database.client, me.id, { now });
    const other = await createAdminSession(database.client, me.id, { now });
    expect(
      CurrentSessionBody.parse((await getSession(testApp, other.token)).json()).data.admin
        .displayName,
    ).toBe('Old Name'); // cached with the old name

    const response = await testApp.app.inject({
      method: 'PATCH',
      url: '/v1/admin/auth/profile',
      headers: adminWriteHeaders(current.token),
      cookies: { [COOKIE]: current.token },
      payload: { displayName: '  New Name ' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { displayName: 'New Name' } });
    const stored = await database.client.adminUser.findUniqueOrThrow({ where: { id: me.id } });
    expect(stored.displayName).toBe('New Name');
    for (const token of [current.token, other.token]) {
      const session = CurrentSessionBody.parse((await getSession(testApp, token)).json()).data;
      expect(session.admin.displayName).toBe('New Name');
    }
    const audit = await database.client.auditLog.findFirst({
      where: { action: 'auth.profile.updated', adminUserId: me.id },
    });
    expect(audit?.summary).toBe('Changed their name');
    await testApp.close();
  });

  it('refuses an empty or too long name with 400 and changes nothing', async () => {
    const testApp = await appAt();
    const me = await createAdminUser(database.client, { displayName: 'Kept' });
    const current = await createAdminSession(database.client, me.id, {
      now: testApp.clock.now(),
    });

    for (const displayName of ['   ', 'x'.repeat(101)]) {
      const response = await testApp.app.inject({
        method: 'PATCH',
        url: '/v1/admin/auth/profile',
        headers: adminWriteHeaders(current.token),
        cookies: { [COOKIE]: current.token },
        payload: { displayName },
      });
      expect(response.statusCode).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    }
    const stored = await database.client.adminUser.findUniqueOrThrow({ where: { id: me.id } });
    expect(stored.displayName).toBe('Kept');
    await testApp.close();
  });

  it('needs the CSRF token like every change', async () => {
    const testApp = await appAt();
    const me = await createAdminUser(database.client);
    const current = await createAdminSession(database.client, me.id, {
      now: testApp.clock.now(),
    });

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/sessions/end-others',
      headers: ADMIN_ORIGIN_HEADER,
      cookies: { [COOKIE]: current.token },
    });

    expect(response.statusCode).toBe(403);
    await testApp.close();
  });
});

describe('the admin route guard', () => {
  it('answers 401 TOTP_REQUIRED when a session waiting for two-factor calls a full-session route', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client, { totpSecretEncrypted: 'v:n:c:t' });
    const token = cookieToken(await login(testApp, admin.email, TEST_ADMIN_PASSWORD));

    const response = await testApp.app.inject({
      url: '/v1/admin/auth/sessions',
      cookies: { [COOKIE]: token },
    });

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('TOTP_REQUIRED');
    await testApp.close();
  });

  it('ignores a cookie with our name but without the __Host- prefix', async () => {
    const testApp = await appAt();
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, {
      now: testApp.clock.now(),
    });

    const response = await testApp.app.inject({
      url: '/v1/admin/auth/session',
      cookies: { zappyo_admin: session.token },
    });

    expect(response.statusCode).toBe(401);
    await testApp.close();
  });
});
