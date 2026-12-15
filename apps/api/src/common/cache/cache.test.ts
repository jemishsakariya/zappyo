import { Writable } from 'node:stream';

import { pino } from 'pino';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createUnreachableRedis } from '#test/helpers/test-redis.js';

import { createCache } from './cache.js';
import { createRedisKeys } from './redis.js';

const redis = createUnreachableRedis();
afterAll(() => {
  redis.disconnect();
});

describe('cache with Redis down', () => {
  it('loads from the source every time and logs a warning', async () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const cache = createCache({ redis, keys: createRedisKeys('test'), logger: pino(destination) });
    const load = vi.fn(() => Promise.resolve(7));

    const first = await cache.getOrLoad('down', { ttlSeconds: 60, schema: z.number() }, load);
    const second = await cache.getOrLoad('down', { ttlSeconds: 60, schema: z.number() }, load);

    expect([first, second]).toEqual([7, 7]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(lines.some((line) => line.includes('cache read failed'))).toBe(true);
  });

  it('does not throw when invalidating', async () => {
    const cache = createCache({
      redis,
      keys: createRedisKeys('test'),
      logger: pino({ level: 'silent' }),
    });

    await expect(cache.invalidate(['down'])).resolves.toBeUndefined();
  });

  it('loads a grouped value from the source and does not throw when clearing groups', async () => {
    const cache = createCache({
      redis,
      keys: createRedisKeys('test'),
      logger: pino({ level: 'silent' }),
    });
    const load = vi.fn(() => Promise.resolve(8));

    const value = await cache.getOrLoad(
      'grouped',
      { ttlSeconds: 60, schema: z.number(), group: 'group' },
      load,
    );

    expect(value).toBe(8);
    expect(load).toHaveBeenCalledTimes(1);
    await expect(cache.invalidateGroups(['group'])).resolves.toBeUndefined();
  });
});
