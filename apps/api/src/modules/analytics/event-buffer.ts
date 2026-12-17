/**
 * The Redis list analytics events wait in until `flush-event-buffer` stores them (P7-BE-02, decision
 * BE-0006). Pushing never fails the caller: when Redis cannot be reached the events are dropped and counted,
 * and the count is logged (at most once a minute), because analytics must never break the site.
 */
import type { BufferedAnalyticsEvent } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';

/**
 * The most events the list keeps. If the worker stops for long, the oldest are dropped instead of filling
 * Redis' memory (about 500 bytes each, so about 100 MB at most).
 */
export const EVENT_BUFFER_MAX_EVENTS = 200_000;
/** How often the dropped-event count is logged while Redis is down. */
const DROPPED_LOG_INTERVAL_MS = 60_000;

export interface EventBuffer {
  /** Adds the events to the end of the list. Never throws: on failure the events are dropped and counted. */
  push(events: readonly BufferedAnalyticsEvent[]): Promise<void>;
  /** Counts events dropped before they reached the list because Redis failed (the visitor salt). */
  countDropped(count: number, error: unknown): void;
  /** Events this process dropped because Redis failed, since it started. */
  droppedCount(): number;
}

export function createEventBuffer({
  redis,
  keys,
  logger,
}: {
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
}): EventBuffer {
  const key = keys.key('analytics', 'buffer');
  let dropped = 0;
  let lastLoggedAt = Number.NEGATIVE_INFINITY;

  function countDropped(count: number, error: unknown): void {
    dropped += count;
    const now = Date.now();
    if (now - lastLoggedAt >= DROPPED_LOG_INTERVAL_MS) {
      lastLoggedAt = now;
      logger.warn(
        { err: error, droppedEvents: dropped },
        'analytics events dropped: the buffer could not be reached',
      );
    }
  }

  return {
    async push(events) {
      if (events.length === 0) {
        return;
      }
      try {
        const results = await redis
          .multi()
          .rpush(key, ...events.map((event) => JSON.stringify(event)))
          .ltrim(key, -EVENT_BUFFER_MAX_EVENTS, -1)
          .exec();
        const failed = results?.find(([error]) => error !== null);
        if (results === null || failed !== undefined) {
          throw failed?.[0] ?? new Error('The analytics buffer transaction was discarded.');
        }
      } catch (error) {
        countDropped(events.length, error);
      }
    },
    countDropped,
    droppedCount: () => dropped,
  };
}
