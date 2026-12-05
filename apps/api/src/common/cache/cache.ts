/**
 * The cache helper (kyp/backend/caching.md rules 2–4). Every cached value has a TTL. When Redis fails, the
 * value is loaded from its source and a warning is logged: Redis being down never takes the site down.
 */
import type { Logger } from 'pino';
import type { z } from 'zod';

import type { RedisClient, RedisKeys } from './redis.js';

export interface Cache {
  /**
   * Return the cached value for `name`, or call `load`, store its result for `ttlSeconds` and return it.
   * A cached value that no longer matches `schema` is treated as missing.
   */
  getOrLoad<Value>(
    name: string,
    options: { ttlSeconds: number; schema: z.ZodType<Value> },
    load: () => Promise<Value>,
  ): Promise<Value>;
  /** Remove cached values. Call after the transaction that changed their source has committed. */
  invalidate(names: readonly string[]): Promise<void>;
}

export interface CacheDependencies {
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
}

export function createCache({ redis, keys, logger }: CacheDependencies): Cache {
  const keyOf = (name: string): string => keys.key('cache', name);

  async function readCached<Value>(
    key: string,
    schema: z.ZodType<Value>,
  ): Promise<Value | undefined> {
    try {
      const raw = await redis.get(key);
      if (raw === null) {
        return undefined;
      }
      const parsed = schema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      logger.warn({ err: error, key }, 'cache read failed; loading from the source');
      return undefined;
    }
  }

  return {
    async getOrLoad(name, { ttlSeconds, schema }, load) {
      const key = keyOf(name);
      const cached = await readCached(key, schema);
      if (cached !== undefined) {
        return cached;
      }
      const value = await load();
      try {
        await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch (error) {
        logger.warn({ err: error, key }, 'cache write failed');
      }
      return value;
    },

    async invalidate(names) {
      if (names.length === 0) {
        return;
      }
      try {
        await redis.del(...names.map(keyOf));
      } catch (error) {
        // The TTL still bounds how stale the value can get.
        logger.warn({ err: error, names }, 'cache invalidation failed');
      }
    },
  };
}
