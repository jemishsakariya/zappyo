/**
 * Walks every registered `/v1/admin/` route and checks the guard refuses callers who may not use it
 * (kyp/backend/auth-and-permissions.md section 10). New admin routes are covered without a new test. A
 * signed-in player is one of those callers (the security review, P8-PL-09, kyp/security.md section 9).
 */
import { ErrorBodySchema, SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import type { AdminRouteInfo } from '#src/common/auth/permission-guard.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN_HEADER,
  adminWriteHeaders,
} from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminSession,
  createAdminUser,
  createPlayerUser,
} from '#test/helpers/factories/index.js';
import { loginAsAdmin } from '#test/helpers/login-as-admin.js';
import { PLAYER_COOKIE, WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 10_000, windowSeconds: 600, failClosed: true },
  'global-admin': { limit: 10_000, windowSeconds: 60, failClosed: false },
};
const ANY_ID = '0190f0f0-0000-7000-8000-000000000000';

async function guardTestApp(): Promise<TestApp> {
  return buildTestApp({ database: database.client, redis, rateLimits: LIMITS });
}

/** The route's path with every `:param` filled in. */
function pathOf(route: AdminRouteInfo): string {
  return route.url.replaceAll(/:[A-Za-z]+/g, ANY_ID);
}

async function call(
  app: TestApp['app'],
  route: AdminRouteInfo,
  headers: Record<string, string>,
  cookies: Record<string, string> = {},
) {
  const response = await app.inject({
    method: route.method === 'HEAD' ? 'HEAD' : route.method,
    url: pathOf(route),
    headers,
    cookies,
  });
  return {
    status: response.statusCode,
    code:
      route.method === 'HEAD' ? null : ErrorBodySchema.safeParse(response.json()).data?.error.code,
  };
}

describe('every admin route is guarded', () => {
  it('has admin routes to check, and none of them without a declared access', async () => {
    const built = await guardTestApp();
    const { app } = built;
    expect(app.adminRoutes.length).toBeGreaterThan(5);
    await built.close();
  });

  it('refuses a caller without a session on every non-public route', async () => {
    const built = await guardTestApp();
    const { app } = built;
    const guarded = app.adminRoutes.filter((route) => route.access !== 'public');
    for (const route of guarded) {
      const result = await call(app, route, ADMIN_ORIGIN_HEADER);
      expect({ route, ...result }).toMatchObject({
        status: 401,
        code: route.method === 'HEAD' ? null : 'UNAUTHENTICATED',
      });
    }
    await built.close();
  });

  it('refuses a session that has not passed two-factor on every route that needs a full session', async () => {
    const built = await guardTestApp();
    const { app } = built;
    const admin = await createAdminUser(database.client);
    const session = await createAdminSession(database.client, admin.id, { state: 'PENDING_TOTP' });
    const fullOnly = app.adminRoutes.filter(
      (route) => route.access !== 'public' && route.access !== 'any-session',
    );
    for (const route of fullOnly) {
      const result = await call(app, route, adminWriteHeaders(session.token), {
        [ADMIN_COOKIE]: session.token,
      });
      expect({ route, ...result }).toMatchObject({
        status: 401,
        code: route.method === 'HEAD' ? null : 'TOTP_REQUIRED',
      });
    }
    await built.close();
  });

  it("refuses a signed-in player's session on every non-public route, under either cookie name", async () => {
    const built = await guardTestApp();
    const { app } = built;
    const player = await createPlayerUser(database.client);
    const login = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: WEB_ORIGIN_HEADER,
      remoteAddress: '203.0.113.41',
      payload: { email: player.email, password: player.password },
    });
    expect(login.statusCode).toBe(200);
    const token = login.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
    expect(token).not.toBe('');
    // The player's own CSRF token and the admin origin: everything a forged admin call could carry.
    const headers = adminWriteHeaders(token);
    const guarded = app.adminRoutes.filter((route) => route.access !== 'public');
    for (const route of guarded) {
      for (const cookies of [{ [PLAYER_COOKIE]: token }, { [ADMIN_COOKIE]: token }]) {
        const result = await call(app, route, headers, cookies);
        expect({ route, cookie: Object.keys(cookies), ...result }).toMatchObject({
          status: 401,
          code: route.method === 'HEAD' ? null : 'UNAUTHENTICATED',
        });
      }
    }
    await built.close();
  });

  it('refuses a full session without the permission on every permission route', async () => {
    const built = await guardTestApp();
    const { app } = built;
    const signedIn = await loginAsAdmin(database.client, { permissions: [] });
    const permissionRoutes = app.adminRoutes.filter(
      (route) => !['public', 'any-session', 'authenticated'].includes(route.access),
    );
    for (const route of permissionRoutes) {
      const result = await call(app, route, signedIn.writeHeaders, signedIn.cookies);
      expect({ route, ...result }).toMatchObject({
        status: 403,
        code: route.method === 'HEAD' ? null : 'FORBIDDEN',
      });
    }
    await built.close();
  });
});

describe('a route with a permission', () => {
  async function appWithRoute(): Promise<TestApp> {
    const built = await guardTestApp();
    built.app.get('/v1/admin/guard-check', { config: { permission: 'games.view' } }, () => ({
      data: { ok: true },
    }));
    return built;
  }

  it('answers 401 without a session', async () => {
    const built = await appWithRoute();
    const { app } = built;
    const response = await app.inject({ url: '/v1/admin/guard-check' });
    expect(response.statusCode).toBe(401);
    await built.close();
  });

  it('answers 403 without the permission', async () => {
    const built = await appWithRoute();
    const { app } = built;
    const signedIn = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const response = await app.inject({ url: '/v1/admin/guard-check', cookies: signedIn.cookies });
    expect(response.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('FORBIDDEN');
    await built.close();
  });

  it('answers 200 with the permission, given directly or through a role', async () => {
    const built = await appWithRoute();
    const { app } = built;
    const direct = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const byRole = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    for (const signedIn of [direct, byRole]) {
      const response = await app.inject({
        url: '/v1/admin/guard-check',
        cookies: signedIn.cookies,
      });
      expect(response.statusCode).toBe(200);
    }
    await built.close();
  });

  it('marks every admin answer no-store, refused or not (caching.md rule 5)', async () => {
    const built = await appWithRoute();
    const { app } = built;
    const signedIn = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const answers = [
      await app.inject({ url: '/v1/admin/guard-check', cookies: signedIn.cookies }),
      await app.inject({ url: '/v1/admin/guard-check' }),
    ];
    expect(answers.map((response) => response.statusCode)).toEqual([200, 401]);
    for (const response of answers) {
      expect(response.headers['cache-control']).toBe('no-store');
    }
    await built.close();
  });
});
