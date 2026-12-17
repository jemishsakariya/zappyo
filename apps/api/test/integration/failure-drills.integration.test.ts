/**
 * P8-BE-10, the failure drills done locally: PostgreSQL, Redis and storage (Garage) each stop while the
 * API runs and come back, and the API answers clearly while one is down and heals without a restart
 * (kyp/backend/performance.md section 7). Each dependency is reached through a fault proxy
 * (`startFaultProxy`), so stopping it never touches the shared development services.
 */
import { createDatabaseClient, type DatabaseClient } from '@zappyo/database';
import { startFaultProxy, type FaultProxy } from '@zappyo/test-fixtures';
import { ErrorBodySchema, ReadinessSchema, SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';
import { pino } from 'pino';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRedisClient, type RedisClient } from '#src/common/cache/redis.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { ADMIN_ORIGIN_HEADER } from '#test/helpers/admin-requests.js';
import { loginAsAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const READY = { status: 'ok', dependencies: { database: 'ok', redis: 'ok', storage: 'ok' } };

/** The same URL, through the proxy on 127.0.0.1. */
function throughProxy(url: string, proxy: FaultProxy): string {
  const changed = new URL(url);
  changed.hostname = '127.0.0.1';
  changed.port = String(proxy.port);
  return changed.toString();
}

/** A proxy in front of the service `url` names. */
function proxyFor(url: string): Promise<FaultProxy> {
  const { hostname, port } = new URL(url);
  return startFaultProxy({ host: hostname, port: Number(port) });
}

async function readiness(testApp: TestApp): Promise<{ status: number; body: unknown }> {
  const response = await testApp.app.inject({ url: '/health/ready' });
  return { status: response.statusCode, body: ReadinessSchema.parse(response.json()) };
}

/** Asks `read` until it gives `expected`, for at most `limitMs`; a dependency coming back takes a moment. */
async function eventually<Value>(
  read: () => Promise<Value>,
  expected: Value,
  limitMs = 10_000,
): Promise<Value> {
  const until = Date.now() + limitMs;
  let value = await read();
  while (JSON.stringify(value) !== JSON.stringify(expected) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    value = await read();
  }
  return value;
}

const statusOf = async (testApp: TestApp, url: string): Promise<number> =>
  (await testApp.app.inject({ url })).statusCode;

describe('PostgreSQL stops and comes back', () => {
  let proxy: FaultProxy;
  let client: DatabaseClient;
  let testApp: TestApp;

  beforeAll(async () => {
    proxy = await proxyFor(database.url);
    client = createDatabaseClient({ url: throughProxy(database.url, proxy), poolMax: 2 });
    testApp = await buildTestApp({ database: client, redis, environment: STORAGE_ENV });
  });

  afterAll(async () => {
    await testApp.close();
    await client.$disconnect();
    await proxy.close();
  });

  it('answers 503 with Retry-After while it is down, and heals without a restart', async () => {
    expect(await statusOf(testApp, '/v1/tags')).toBe(200);

    await proxy.stop();
    const down = await testApp.app.inject({ url: '/v1/tags' });
    expect(down.statusCode, down.body).toBe(503);
    expect(ErrorBodySchema.parse(down.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(down.headers['retry-after']).toBeDefined();
    expect(await readiness(testApp)).toEqual({
      status: 503,
      body: {
        status: 'unavailable',
        dependencies: { database: 'down', redis: 'ok', storage: 'ok' },
      },
    });
    expect(await statusOf(testApp, '/health/live')).toBe(200);

    await proxy.start();
    expect(await eventually(() => statusOf(testApp, '/v1/tags'), 200)).toBe(200);
    expect((await readiness(testApp)).status).toBe(200);
  });
});

describe('Redis stops and comes back', () => {
  let proxy: FaultProxy;
  let client: RedisClient;
  let testApp: TestApp;

  beforeAll(async () => {
    const url = inject('redisUrl');
    proxy = await proxyFor(url);
    client = createRedisClient({
      url: throughProxy(url, proxy),
      logger: pino({ level: 'silent' }),
    });
    testApp = await buildTestApp({
      database: database.client,
      redis: { client, keys: redis.keys },
      environment: STORAGE_ENV,
    });
    await eventually(() => Promise.resolve(client.status), 'ready');
  });

  afterAll(async () => {
    await testApp.close();
    client.disconnect();
    await proxy.close();
  });

  afterEach(async () => {
    await proxy.start();
  });

  it('keeps public reads answering from the database while it is down', async () => {
    expect(await statusOf(testApp, '/v1/categories')).toBe(200);

    await proxy.stop();
    expect(await statusOf(testApp, '/v1/categories')).toBe(200);
    expect(await statusOf(testApp, '/v1/homepage')).toBe(200);
    expect(await statusOf(testApp, '/v1/games')).toBe(200);
    expect(await readiness(testApp)).toEqual({
      status: 503,
      body: {
        status: 'unavailable',
        dependencies: { database: 'ok', redis: 'down', storage: 'ok' },
      },
    });
    expect(
      testApp.logLines.some((line) => line.msg === 'cache read failed; loading from the source'),
    ).toBe(true);
  });

  it('closes the login door (its limit fails closed) and admin sessions still work from the database', async () => {
    const admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    await proxy.stop();

    const login = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      headers: ADMIN_ORIGIN_HEADER,
      payload: { email: 'nobody@zappyo.test', password: 'not-the-password-123' },
    });
    expect(login.statusCode, login.body).toBe(503);
    const session = await testApp.app.inject({
      url: '/v1/admin/games?page=1&pageSize=5',
      cookies: admin.cookies,
    });
    expect(session.statusCode, session.body).toBe(200);
  });

  it('heals by itself: ready again and caching again once it is back', async () => {
    await proxy.stop();
    expect((await readiness(testApp)).status).toBe(503);

    await proxy.start();
    expect((await eventually(() => readiness(testApp), { status: 200, body: READY })).status).toBe(
      200,
    );
    await testApp.app.inject({ url: '/v1/categories' });
    const cached = await redis.client.keys(redis.keys.key('cache', 'categories:*'));
    expect(cached.length).toBeGreaterThan(0);
  });
});

describe('storage stops and comes back', () => {
  let proxy: FaultProxy;
  let testApp: TestApp;

  beforeAll(async () => {
    const endpoint = STORAGE_ENV.STORAGE_ENDPOINT ?? '';
    proxy = await proxyFor(endpoint);
    testApp = await buildTestApp({
      database: database.client,
      redis,
      environment: { ...STORAGE_ENV, STORAGE_ENDPOINT: throughProxy(endpoint, proxy) },
    });
  });

  afterAll(async () => {
    await testApp.close();
    await proxy.close();
  });

  it('answers 503 STORAGE_UNAVAILABLE for an upload while it is down, and heals without a restart', async () => {
    const admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    const game = await database.client.game.create({
      data: {
        gameKey: `drill${String(Date.now()).slice(-8)}`,
        slug: `drill-${String(Date.now())}`,
        title: 'Storage drill',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
    const openUpload = () =>
      testApp.app.inject({
        method: 'POST',
        url: '/v1/admin/upload-sessions',
        cookies: admin.cookies,
        headers: admin.writeHeaders,
        payload: {
          purpose: 'GAME_BUILD',
          kind: 'ZIP',
          gameId: game.id,
          fileName: 'game.zip',
          sizeBytes: 10,
        },
      });

    await proxy.stop();
    const down = await openUpload();
    expect(down.statusCode, down.body).toBe(503);
    expect(ErrorBodySchema.parse(down.json()).error.code).toBe('STORAGE_UNAVAILABLE');
    expect(await readiness(testApp)).toEqual({
      status: 503,
      body: {
        status: 'unavailable',
        dependencies: { database: 'ok', redis: 'ok', storage: 'down' },
      },
    });
    // The public site does not read storage: its pages still answer.
    expect(await statusOf(testApp, '/v1/games')).toBe(200);

    await proxy.start();
    expect((await eventually(() => readiness(testApp), { status: 200, body: READY })).status).toBe(
      200,
    );
    const back = await openUpload();
    expect(back.statusCode, back.body).toBe(201);
  });
});
