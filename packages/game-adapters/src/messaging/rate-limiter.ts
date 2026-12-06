/**
 * How many messages of each type a game may send, and the counter that enforces it
 * (kyp/frontend/game-player.md section 10, check 8). A game over its limit has its extra messages dropped.
 */
import type { MessageType } from '@zappyo/game-sdk';

/** The types a game sends to the host. */
export type GameMessageType =
  | 'sdk_hello'
  | 'loading_progress'
  | 'game_ready'
  | 'game_started'
  | 'game_paused'
  | 'game_resumed'
  | 'game_over'
  | 'ad_request'
  | 'progress_save'
  | 'progress_load'
  | 'fatal_error';

export interface RateLimit {
  /** At most this many messages… */
  readonly count: number;
  /** …in any window of this many milliseconds. */
  readonly perMilliseconds: number;
}

const MINUTE = 60_000;

/**
 * Generous for a real game, small enough that a broken or hostile one cannot flood the player. A frame gets
 * a new counter on every load.
 */
export const MESSAGE_RATE_LIMITS: Readonly<Record<GameMessageType, RateLimit>> = {
  sdk_hello: { count: 3, perMilliseconds: MINUTE },
  loading_progress: { count: 20, perMilliseconds: 1_000 },
  game_ready: { count: 5, perMilliseconds: MINUTE },
  game_started: { count: 30, perMilliseconds: MINUTE },
  game_paused: { count: 30, perMilliseconds: MINUTE },
  game_resumed: { count: 30, perMilliseconds: MINUTE },
  game_over: { count: 30, perMilliseconds: MINUTE },
  ad_request: { count: 6, perMilliseconds: MINUTE },
  progress_save: { count: 6, perMilliseconds: MINUTE },
  progress_load: { count: 6, perMilliseconds: MINUTE },
  fatal_error: { count: 3, perMilliseconds: MINUTE },
};

export interface RateLimiter {
  /** Counts the message and says whether it is within its type's limit. */
  allow(type: MessageType, now: number): boolean;
}

/** A sliding-window counter per message type. A type with no limit (one the host sends) is never allowed. */
export function createRateLimiter(
  limits: Readonly<Partial<Record<MessageType, RateLimit>>> = MESSAGE_RATE_LIMITS,
): RateLimiter {
  const sent = new Map<MessageType, number[]>();
  return {
    allow(type, now) {
      const limit = limits[type];
      if (limit === undefined) {
        return false;
      }
      const recent = (sent.get(type) ?? []).filter((time) => now - time < limit.perMilliseconds);
      const isAllowed = recent.length < limit.count;
      if (isAllowed) {
        recent.push(now);
      }
      sent.set(type, recent);
      return isAllowed;
    },
  };
}
