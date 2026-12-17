/**
 * The visitor hash (P7-BE-03, decision 0030 section 3): HMAC-SHA-256 of the browser's per-tab id with a
 * random salt for the UTC day. The same tab on the same day gives the same hash, so a day's visitors can be
 * counted; the next day's salt is new, so days cannot be joined, and once a salt has expired nobody (not
 * even us) can tell which tab a hash came from. The tab id itself is never stored.
 *
 * Every API process shares the day's salt through Redis (`SET NX`, kept two days so an event dated
 * yesterday still finds it). A process keeps the salts it read in memory.
 */
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import { analyticsVisitorHashOf, randomHex } from '../../common/crypto/index.js';

/** A salt is kept two days: events may be up to 24 hours old. */
export const VISITOR_SALT_TTL_SECONDS = 2 * 24 * 60 * 60;
const SALT_BYTES = 32;
/** Salts kept in memory: today's and yesterday's are all an event can need. */
const SALTS_KEPT_IN_MEMORY = 3;

/** The hash of one tab id with one day's salt, as 64 hex characters. */
export function visitorHashOf(tabId: string, salt: string): string {
  return analyticsVisitorHashOf(tabId, salt);
}

/** The UTC calendar date of a moment, `YYYY-MM-DD`. */
export function utcDateOf(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

export interface VisitorHasher {
  /** The tab's hash for the UTC day of `occurredAt`. Fails when Redis cannot be reached. */
  hash(tabId: string, occurredAt: Date): Promise<string>;
}

export function createVisitorHasher({
  redis,
  keys,
}: {
  redis: RedisClient;
  keys: RedisKeys;
}): VisitorHasher {
  const salts = new Map<string, string>();

  async function saltOf(date: string): Promise<string> {
    const known = salts.get(date);
    if (known !== undefined) {
      return known;
    }
    const key = keys.key('analytics', 'salt', date);
    // The first process to ask creates the day's salt; every other one reads it.
    await redis.set(key, randomHex(SALT_BYTES), 'EX', VISITOR_SALT_TTL_SECONDS, 'NX');
    const salt = await redis.get(key);
    if (salt === null) {
      throw new Error(`The visitor salt for ${date} disappeared from Redis.`);
    }
    salts.set(date, salt);
    for (const oldDate of [...salts.keys()].sort().slice(0, -SALTS_KEPT_IN_MEMORY)) {
      salts.delete(oldDate);
    }
    return salt;
  }

  return {
    async hash(tabId, occurredAt) {
      return visitorHashOf(tabId, await saltOf(utcDateOf(occurredAt)));
    },
  };
}
