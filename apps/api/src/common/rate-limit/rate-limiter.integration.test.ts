import { setTimeout as sleep } from 'node:timers/promises';

import { ErrorBodySchema } from '@zappyo/validation';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { buildTestApp, TEST_HASH_KEY, TEST_WEB_ORIGIN } from '#test/helpers/build-test-app.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { sha256Hex } from '../crypto/index.js';
import { RateLimitedError } from '../errors/index.js';
import { DEFAULT_RATE_LIMITS, type RateLimitRules } from './buckets.js';
import { createRateLimiter } from './rate-limiter.js';

const redis = useTestRedis();
// The admin guard looks the session cookie up in the database.
const database = useTestDatabase();

const SMALL_LIMITS: RateLimitRules = {
  ...DEFAULT_RATE_LIMITS,
  'global-public': { limit: 100, windowSeconds: 60, failClosed: false },
  'admin-login': { limit: 3, windowSeconds: 60, failClosed: true },
  search: { limit: 2, windowSeconds: 1, failClosed: false },
};

function limiter(): ReturnType<typeof createRateLimiter> {
  return createRateLimiter({
    redis: redis.client,
    keys: redis.keys,
    rules: SMALL_LIMITS,
    logger: pino({ level: 'silent' }),
    hashKeyHex: TEST_HASH_KEY,
  });
}

describe('rate limiter with Redis up', () => {
  it('allows the limit and refuses the next request with the seconds left', async () => {
    const rateLimiter = limiter();
    for (let request = 0; request < 3; request += 1) {
      await rateLimiter.consume('admin-login', 'ip:198.51.100.1');
    }

    const refused = rateLimiter.consume('admin-login', 'ip:198.51.100.1');

    const error: unknown = await refused.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    const retryAfterSeconds = error instanceof RateLimitedError ? error.retryAfterSeconds : 0;
    expect(retryAfterSeconds).toBeGreaterThan(0);
    expect(retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('counts each subject on its own and never stores the raw subject', async () => {
    const rateLimiter = limiter();
    for (let request = 0; request < 3; request += 1) {
      await rateLimiter.consume('admin-login', 'ip:198.51.100.2');
    }

    await expect(rateLimiter.consume('admin-login', 'ip:198.51.100.3')).resolves.toBeUndefined();
    const keys = await redis.client.keys(`${redis.keys.key('rl', 'admin-login')}:*`);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.join(' ')).not.toContain('198.51.100');
    // Keyed with HASH_KEY: not the plain SHA-256 anyone could match by trying every address.
    expect(keys.join(' ')).not.toContain(sha256Hex('ip:198.51.100.2').slice(0, 32));
  });

  it('allows requests again after the window ends', async () => {
    const rateLimiter = limiter();
    await rateLimiter.consume('search', 'ip:198.51.100.4');
    await rateLimiter.consume('search', 'ip:198.51.100.4');
    await expect(rateLimiter.consume('search', 'ip:198.51.100.4')).rejects.toBeInstanceOf(
      RateLimitedError,
    );

    await sleep(1_100);

    await expect(rateLimiter.consume('search', 'ip:198.51.100.4')).resolves.toBeUndefined();
  });
});

describe('rate limits on routes', () => {
  it('answers 429 with Retry-After and RATE_LIMITED once a route bucket is used up', async () => {
    const testApp = await buildTestApp({ redis, rateLimits: SMALL_LIMITS });
    testApp.app.post('/v1/test/login', { config: { rateLimit: 'admin-login' } }, () => ({
      ok: true,
    }));

    const statuses: number[] = [];
    for (let request = 0; request < 3; request += 1) {
      statuses.push(
        (
          await testApp.app.inject({
            method: 'POST',
            url: '/v1/test/login',
            headers: { origin: TEST_WEB_ORIGIN },
          })
        ).statusCode,
      );
    }
    const refused = await testApp.app.inject({
      method: 'POST',
      url: '/v1/test/login',
      headers: { origin: TEST_WEB_ORIGIN },
    });

    expect(statuses).toEqual([200, 200, 200]);
    expect(refused.statusCode).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('RATE_LIMITED');
    await testApp.close();
  });

  it('counts global-admin per session when a session cookie is sent, and per IP otherwise', async () => {
    const limits: RateLimitRules = {
      ...SMALL_LIMITS,
      'global-admin': { limit: 1, windowSeconds: 60, failClosed: false },
    };
    const testApp = await buildTestApp({ redis, database: database.client, rateLimits: limits });
    testApp.app.get('/v1/admin/test/ping', { config: { permission: 'public' } }, () => ({
      ok: true,
    }));
    const remoteAddress = '192.0.2.20';
    const asSession = (token: string) =>
      testApp.app.inject({
        url: '/v1/admin/test/ping',
        remoteAddress,
        cookies: { '__Host-zappyo_admin': token },
      });

    const sessionA = [await asSession('a'.repeat(43)), await asSession('a'.repeat(43))];
    const sessionB = await asSession('b'.repeat(43));
    const noCookie = await testApp.app.inject({ url: '/v1/admin/test/ping', remoteAddress });

    expect(sessionA.map((response) => response.statusCode)).toEqual([200, 429]);
    expect(sessionB.statusCode).toBe(200);
    expect(noCookie.statusCode).toBe(200);
    await testApp.close();
  });

  it('does not count the website server’s own requests per IP, and only with the right secret', async () => {
    const websiteSecret = 'test-website-secret-0123456789abcdef';
    const limits: RateLimitRules = {
      ...SMALL_LIMITS,
      'global-public': { limit: 1, windowSeconds: 60, failClosed: false },
      search: { limit: 1, windowSeconds: 60, failClosed: false },
    };
    const testApp = await buildTestApp({
      redis,
      rateLimits: limits,
      environment: { API_WEBSITE_SECRET: websiteSecret },
    });
    testApp.app.get('/v1/test/render', { config: { rateLimit: 'search' } }, () => ({ ok: true }));
    const send = (remoteAddress: string, secret?: string) =>
      testApp.app.inject({
        url: '/v1/test/render',
        remoteAddress,
        headers: secret === undefined ? {} : { 'x-website-secret': secret },
      });

    const website = await Promise.all([1, 2, 3].map(() => send('192.0.2.30', websiteSecret)));
    const wrongSecret = [
      await send('192.0.2.31', 'w'.repeat(36)),
      await send('192.0.2.31', 'w'.repeat(36)),
    ];
    const visitor = [await send('192.0.2.32'), await send('192.0.2.32')];

    expect(website.map((response) => response.statusCode)).toEqual([200, 200, 200]);
    expect(wrongSecret.map((response) => response.statusCode)).toEqual([200, 429]);
    expect(visitor.map((response) => response.statusCode)).toEqual([200, 429]);
    await testApp.close();
  });

  it('exempts nobody when no website secret is configured', async () => {
    const limits: RateLimitRules = {
      ...SMALL_LIMITS,
      'global-public': { limit: 1, windowSeconds: 60, failClosed: false },
    };
    const testApp = await buildTestApp({ redis, rateLimits: limits });
    testApp.app.get('/v1/test/render', () => ({ ok: true }));
    const send = () =>
      testApp.app.inject({
        url: '/v1/test/render',
        remoteAddress: '192.0.2.33',
        headers: { 'x-website-secret': '' },
      });

    expect([(await send()).statusCode, (await send()).statusCode]).toEqual([200, 429]);
    await testApp.close();
  });

  it('applies the global bucket to /v1/ routes but not to health checks', async () => {
    const limits: RateLimitRules = {
      ...SMALL_LIMITS,
      'global-public': { limit: 1, windowSeconds: 60, failClosed: false },
    };
    const testApp = await buildTestApp({ redis, rateLimits: limits });
    testApp.app.get('/v1/test/anything', () => ({ ok: true }));

    // Its own address, so the earlier test's requests do not count here.
    const remoteAddress = '192.0.2.10';
    const first = await testApp.app.inject({ url: '/v1/test/anything', remoteAddress });
    const second = await testApp.app.inject({ url: '/v1/test/anything', remoteAddress });
    const health = await testApp.app.inject({ url: '/health/live', remoteAddress });

    expect([first.statusCode, second.statusCode]).toEqual([200, 429]);
    expect(health.statusCode).toBe(200);
    await testApp.close();
  });
});
