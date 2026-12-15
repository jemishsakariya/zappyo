/**
 * The cache helper (kyp/backend/caching.md rules 2–4). Every cached value has a TTL. When Redis fails, the
 * value is loaded from its source and a warning is logged: Redis being down never takes the site down.
 *
 * A value can belong to a **group** (caching.md section 4): its key then carries the group's version
 * (`cache:{name}:v{n}`, the version kept at `cache:version:{group}`), and `invalidateGroups` raises the
 * version, so every key of the group is skipped at once and simply expires. Unlike deleting a key, this also
 * keeps a slow read that started before a change from putting the old value back where readers will find it.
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
    options: CacheReadOptions<Value>,
    load: () => Promise<Value>,
  ): Promise<Value>;
  /** Remove cached values. Call after the transaction that changed their source has committed. */
  invalidate(names: readonly string[]): Promise<void>;
  /** Make every value of these groups stale. Call after the commit. Never throws. */
  invalidateGroups(groups: readonly string[]): Promise<void>;
}

export interface CacheReadOptions<Value> {
  ttlSeconds: number;
  schema: z.ZodType<Value>;
  /** The group the value belongs to, cleared together by `invalidateGroups`. */
  group?: string;
}

/** A cache that always loads from the source, for tests of the services behind it. */
export const NO_CACHE: Cache = {
  getOrLoad: (_name, _options, load) => load(),
  invalidate: () => Promise.resolve(),
  invalidateGroups: () => Promise.resolve(),
};

export interface CacheDependencies {
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
}

export function createCache({ redis, keys, logger }: CacheDependencies): Cache {
  const keyOf = (name: string): string => keys.key('cache', name);
  const versionKeyOf = (group: string): string => keys.key('cache', `version:${group}`);

  /** The key of `name` now: with its group's version, when it has a group. */
  async function currentKeyOf(name: string, group: string | undefined): Promise<string> {
    if (group === undefined) {
      return keyOf(name);
    }
    const version = await redis.get(versionKeyOf(group));
    return keyOf(`${name}:v${version ?? '0'}`);
  }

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
    async getOrLoad(name, { ttlSeconds, schema, group }, load) {
      let key: string;
      try {
        key = await currentKeyOf(name, group);
      } catch (error) {
        logger.warn({ err: error, name, group }, 'cache read failed; loading from the source');
        return load();
      }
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

    async invalidateGroups(groups) {
      try {
        await Promise.all([...new Set(groups)].map((group) => redis.incr(versionKeyOf(group))));
      } catch (error) {
        // The TTL still bounds how stale the values can get.
        logger.warn({ err: error, groups }, 'cache group invalidation failed');
      }
    },
  };
}
