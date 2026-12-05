import { ErrorBodySchema } from '@zappyo/validation';
import { beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_COOKIE, adminWriteHeaders } from '#test/helpers/admin-requests.js';
import {
  buildTestApp,
  TEST_ADMIN_ORIGIN,
  TEST_WEB_ORIGIN,
  type TestApp,
} from '#test/helpers/build-test-app.js';
import {
  createAdminSession,
  createAdminUser,
  type CreatedAdminSession,
} from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

/** A game served from its own host under the game domain (decision 0016). */
const GAME_HOST_ORIGIN = 'https://k7q2m9x4.play.zappyo.test';

let session: CreatedAdminSession;

beforeAll(async () => {
  const admin = await createAdminUser(database.client);
  session = await createAdminSession(database.client, admin.id);
});

async function appWithTestRoutes(): Promise<TestApp> {
  const testApp = await buildTestApp({ database: database.client, redis });
  testApp.app.post('/v1/admin/test/write', { config: { permission: 'authenticated' } }, () => ({
    ok: true,
  }));
  testApp.app.get('/v1/admin/test/read', { config: { permission: 'authenticated' } }, () => ({
    ok: true,
  }));
  testApp.app.post('/v1/test/public-write', () => ({ ok: true }));
  return testApp;
}

function expectCsrfFailure(response: { statusCode: number; json: () => unknown }): void {
  expect(response.statusCode).toBe(403);
  expect(ErrorBodySchema.parse(response.json()).error.code).toBe('CSRF_FAILED');
}

describe('CSRF on admin routes with a session', () => {
  it('lets a request with our origin and the session token through', async () => {
    const testApp = await appWithTestRoutes();

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/test/write',
      headers: adminWriteHeaders(session.token),
      cookies: { [ADMIN_COOKIE]: session.token },
    });

    expect(response.statusCode).toBe(200);
    await testApp.close();
  });

  const rightToken = (): string => adminWriteHeaders(session.token)['x-csrf-token'] ?? '';
  it.each<[string, () => Record<string, string>]>([
    ['a missing token', () => ({ origin: TEST_ADMIN_ORIGIN })],
    ['a wrong token', () => ({ origin: TEST_ADMIN_ORIGIN, 'x-csrf-token': 'f'.repeat(64) })],
    ['a wrong origin', () => ({ origin: 'https://evil.example', 'x-csrf-token': rightToken() })],
    ['a missing origin', () => ({ 'x-csrf-token': rightToken() })],
    ['a game-host origin', () => ({ origin: GAME_HOST_ORIGIN, 'x-csrf-token': rightToken() })],
    ['the website origin', () => ({ origin: TEST_WEB_ORIGIN, 'x-csrf-token': rightToken() })],
  ])('refuses %s with 403 CSRF_FAILED', async (_case, headers) => {
    const testApp = await appWithTestRoutes();

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/test/write',
      headers: headers(),
      cookies: { [ADMIN_COOKIE]: session.token },
    });

    expectCsrfFailure(response);
    await testApp.close();
  });

  it('ignores a cookie with our name but without the __Host- prefix', async () => {
    const testApp = await appWithTestRoutes();

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/test/write',
      headers: adminWriteHeaders(session.token),
      cookies: { zappyo_admin: session.token },
    });

    expect(response.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('UNAUTHENTICATED');
    await testApp.close();
  });

  it('leaves GET requests alone', async () => {
    const testApp = await appWithTestRoutes();

    const response = await testApp.app.inject({
      url: '/v1/admin/test/read',
      cookies: { [ADMIN_COOKIE]: session.token },
    });

    expect(response.statusCode).toBe(200);
    await testApp.close();
  });
});

describe('CSRF on routes without a session', () => {
  it('checks only the origin on the admin login route', async () => {
    const testApp = await appWithTestRoutes();
    const body = { email: 'nobody@example.com', password: 'whatever' };

    const fromAdmin = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      headers: { origin: TEST_ADMIN_ORIGIN },
      payload: body,
    });
    const fromGame = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      headers: { origin: GAME_HOST_ORIGIN },
      payload: body,
    });
    const noOrigin = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      payload: body,
    });

    expect(fromAdmin.statusCode).toBe(401); // reached the login check
    expectCsrfFailure(fromGame);
    expectCsrfFailure(noOrigin);
    await testApp.close();
  });

  it('expects the website origin on public routes', async () => {
    const testApp = await appWithTestRoutes();

    const fromWeb = await testApp.app.inject({
      method: 'POST',
      url: '/v1/test/public-write',
      headers: { origin: TEST_WEB_ORIGIN },
    });
    const fromAdmin = await testApp.app.inject({
      method: 'POST',
      url: '/v1/test/public-write',
      headers: { origin: TEST_ADMIN_ORIGIN },
    });

    expect(fromWeb.statusCode).toBe(200);
    expectCsrfFailure(fromAdmin);
    await testApp.close();
  });
});
