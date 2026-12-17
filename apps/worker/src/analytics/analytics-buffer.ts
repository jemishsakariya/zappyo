/**
 * The worker's side of the analytics buffer (P7-BE-04, decision BE-0006): the Redis list the API pushes
 * events onto (`analyticsBufferKeyOf`). `take` removes events from the head atomically (`LPOP` with a
 * count), so two workers never take the same events; `putBack` returns a batch that could not be stored to
 * the head, in its order, so it is the next one taken.
 */
import type { Redis } from 'ioredis';

export interface AnalyticsBuffer {
  /** Removes and returns up to `count` raw events, oldest first. */
  take(count: number): Promise<string[]>;
  /** Puts events back at the head of the list, in the order given. */
  putBack(events: readonly string[]): Promise<void>;
}

export function createAnalyticsBuffer({
  redis,
  key,
}: {
  redis: Redis;
  key: string;
}): AnalyticsBuffer {
  return {
    async take(count) {
      return (await redis.lpop(key, count)) ?? [];
    },
    async putBack(events) {
      if (events.length === 0) {
        return;
      }
      // LPUSH adds each value at the head in turn, so the last one pushed ends first: push them reversed.
      await redis.lpush(key, ...[...events].reverse());
    },
  };
}
