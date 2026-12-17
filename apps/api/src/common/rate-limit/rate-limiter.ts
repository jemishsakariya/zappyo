/**
 * Fixed-window counters in Redis: the first request of a window creates the counter with an expiry; each
 * request adds one. Over the limit, the caller gets `RATE_LIMITED` with the seconds left in the window.
 */
import type { Logger } from 'pino';

import type { RedisClient, RedisKeys } from '../cache/redis.js';
import { createKeyedHasher } from '../crypto/index.js';
import { RateLimitedError, ServiceUnavailableError } from '../errors/index.js';
import type { RateLimitBucket, RateLimitRules } from './buckets.js';

export interface RateLimiter {
  /**
   * Count one request of `subject` (for example `ip:{address}` or `email:{address}`) in `bucket`.
   * Throws `RateLimitedError` over the limit, and `ServiceUnavailableError` when Redis is down and the
   * bucket fails closed.
   */
  consume(bucket: RateLimitBucket, subject: string): Promise<void>;
}

export interface RateLimiterDependencies {
  redis: RedisClient;
  keys: RedisKeys;
  rules: RateLimitRules;
  logger: Logger;
  /** `HASH_KEY`: subjects are hashed with it, so keys hold no IP address or email, not even guessably. */
  hashKeyHex: string;
}

/** Enough of the hash to keep subjects apart, and short keys. */
const SUBJECT_HASH_LENGTH = 32;

export function createRateLimiter({
  redis,
  keys,
  rules,
  logger,
  hashKeyHex,
}: RateLimiterDependencies): RateLimiter {
  const hashSubject = createKeyedHasher(hashKeyHex, 'zappyo-rate-limit-subject');
  async function count(
    key: string,
    windowSeconds: number,
  ): Promise<{ total: number; ttl: number }> {
    const results = await redis.multi().incr(key).expire(key, windowSeconds, 'NX').ttl(key).exec();
    const total = Number(results?.[0]?.[1]);
    const ttl = Number(results?.[2]?.[1]);
    if (!Number.isFinite(total) || !Number.isFinite(ttl)) {
      throw new Error('Unexpected answer from Redis for a rate-limit counter.');
    }
    return { total, ttl };
  }

  return {
    async consume(bucket, subject) {
      const rule = rules[bucket];
      const key = keys.key('rl', bucket, hashSubject(subject).slice(0, SUBJECT_HASH_LENGTH));
      let counted: { total: number; ttl: number };
      try {
        counted = await count(key, rule.windowSeconds);
      } catch (error) {
        logger.warn({ err: error, bucket }, 'rate limit check failed');
        if (rule.failClosed) {
          throw new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'Please try again in a moment.');
        }
        return;
      }
      if (counted.total > rule.limit) {
        throw new RateLimitedError(Math.max(counted.ttl, 1));
      }
    },
  };
}
