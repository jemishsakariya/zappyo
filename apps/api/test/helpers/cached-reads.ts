/**
 * For tests that change public data straight in the database, not through the API: the API's cached public
 * reads (kyp/backend/caching.md section 4) do not see such a change until they expire, so the test makes
 * them stale itself, as the cache invalidator would after a real change.
 */
import { pino } from 'pino';

import { createCache } from '../../src/common/cache/cache.js';
import { CACHED_READS } from '../../src/common/cache/cached-reads.js';
import type { TestRedis } from './test-redis.js';

export async function forgetCachedReads(redis: TestRedis): Promise<void> {
  const cache = createCache({
    redis: redis.client,
    keys: redis.keys,
    logger: pino({ level: 'silent' }),
  });
  await cache.invalidateGroups(Object.values(CACHED_READS).map((read) => read.group));
}
