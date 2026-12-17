import { pino } from 'pino';
import { afterAll, describe, expect, it } from 'vitest';

import { buildTestApp, TEST_HASH_KEY } from '#test/helpers/build-test-app.js';
import { createUnreachableRedis } from '#test/helpers/test-redis.js';

import { createRedisKeys } from '../cache/redis.js';
import { ServiceUnavailableError } from '../errors/index.js';
import { DEFAULT_RATE_LIMITS } from './buckets.js';
import { createRateLimiter } from './rate-limiter.js';

const redis = createUnreachableRedis();
afterAll(() => {
  redis.disconnect();
});

function limiterWithRedisDown(): ReturnType<typeof createRateLimiter> {
  return createRateLimiter({
    redis,
    keys: createRedisKeys('test'),
    rules: DEFAULT_RATE_LIMITS,
    logger: pino({ level: 'silent' }),
    hashKeyHex: TEST_HASH_KEY,
  });
}

describe('rate limiter with Redis down', () => {
  it('lets a fail-open bucket through', async () => {
    await expect(
      limiterWithRedisDown().consume('search', 'ip:203.0.113.5'),
    ).resolves.toBeUndefined();
  });

  it('refuses a fail-closed bucket with SERVICE_UNAVAILABLE', async () => {
    await expect(
      limiterWithRedisDown().consume('admin-login', 'ip:203.0.113.5'),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it('answers 503 on a fail-closed route and 200 on a fail-open one', async () => {
    const testApp = await buildTestApp();
    testApp.app.get('/v1/test/login', { config: { rateLimit: 'admin-login' } }, () => ({
      ok: true,
    }));
    testApp.app.get('/v1/test/open', () => ({ ok: true }));

    const closed = await testApp.app.inject({ url: '/v1/test/login' });
    const open = await testApp.app.inject({ url: '/v1/test/open' });

    expect(closed.statusCode).toBe(503);
    expect(closed.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    expect(open.statusCode).toBe(200);
    await testApp.close();
  });
});

describe('default buckets', () => {
  it('fail closed exactly for the login-type buckets', () => {
    const failClosed = Object.entries(DEFAULT_RATE_LIMITS)
      .filter(([, rule]) => rule.failClosed)
      .map(([bucket]) => bucket)
      .toSorted();

    expect(failClosed).toEqual([
      'admin-login',
      'contact',
      'email-resend',
      'game-report',
      'password-reset',
      'player-login',
      'register',
      'submission-create',
    ]);
  });
});
