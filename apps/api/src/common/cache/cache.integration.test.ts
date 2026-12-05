import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { useTestRedis } from '#test/helpers/test-redis.js';

import { createCache } from './cache.js';

const redis = useTestRedis();
const logger = pino({ level: 'silent' });
const CountSchema = z.object({ count: z.number() });

describe('cache with Redis up', () => {
  it('loads once and then answers from Redis', async () => {
    const cache = createCache({ redis: redis.client, keys: redis.keys, logger });
    const load = vi.fn(() => Promise.resolve({ count: 1 }));

    const first = await cache.getOrLoad('once', { ttlSeconds: 60, schema: CountSchema }, load);
    const second = await cache.getOrLoad('once', { ttlSeconds: 60, schema: CountSchema }, load);

    expect(first).toEqual({ count: 1 });
    expect(second).toEqual({ count: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stores every value with its TTL under the cache area', async () => {
    const cache = createCache({ redis: redis.client, keys: redis.keys, logger });

    await cache.getOrLoad('with-ttl', { ttlSeconds: 90, schema: CountSchema }, () =>
      Promise.resolve({ count: 2 }),
    );

    const ttl = await redis.client.ttl(redis.keys.key('cache', 'with-ttl'));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(90);
  });

  it('loads again after invalidate', async () => {
    const cache = createCache({ redis: redis.client, keys: redis.keys, logger });
    let count = 0;
    const load = (): Promise<{ count: number }> => {
      count += 1;
      return Promise.resolve({ count });
    };

    await cache.getOrLoad('invalidated', { ttlSeconds: 60, schema: CountSchema }, load);
    await cache.invalidate(['invalidated']);
    const after = await cache.getOrLoad(
      'invalidated',
      { ttlSeconds: 60, schema: CountSchema },
      load,
    );

    expect(after).toEqual({ count: 2 });
  });

  it('treats a cached value of the wrong shape as missing', async () => {
    const cache = createCache({ redis: redis.client, keys: redis.keys, logger });
    await redis.client.set(
      redis.keys.key('cache', 'old-shape'),
      JSON.stringify({ total: 5 }),
      'EX',
      60,
    );

    const value = await cache.getOrLoad('old-shape', { ttlSeconds: 60, schema: CountSchema }, () =>
      Promise.resolve({ count: 3 }),
    );

    expect(value).toEqual({ count: 3 });
  });
});
