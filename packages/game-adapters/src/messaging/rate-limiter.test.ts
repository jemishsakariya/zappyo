import { describe, expect, it } from 'vitest';

import { createRateLimiter, MESSAGE_RATE_LIMITS } from './rate-limiter.js';

describe('createRateLimiter', () => {
  it('allows the limit within a window and drops the rest', () => {
    const limiter = createRateLimiter({ game_over: { count: 2, perMilliseconds: 1_000 } });
    expect([0, 10, 20].map((now) => limiter.allow('game_over', now))).toEqual([true, true, false]);
  });

  it('slides the window: each message frees its place once it is old enough', () => {
    const limiter = createRateLimiter({ game_over: { count: 2, perMilliseconds: 1_000 } });
    limiter.allow('game_over', 0);
    limiter.allow('game_over', 500);
    expect(limiter.allow('game_over', 999)).toBe(false);
    expect(limiter.allow('game_over', 1_000)).toBe(true);
    expect(limiter.allow('game_over', 1_400)).toBe(false);
    expect(limiter.allow('game_over', 1_500)).toBe(true);
  });

  it('does not count dropped messages', () => {
    const limiter = createRateLimiter({ game_over: { count: 1, perMilliseconds: 1_000 } });
    limiter.allow('game_over', 0);
    for (let now = 1; now < 1_000; now += 100) {
      limiter.allow('game_over', now);
    }
    expect(limiter.allow('game_over', 1_000)).toBe(true);
  });

  it('counts each type on its own', () => {
    const limiter = createRateLimiter({
      game_over: { count: 1, perMilliseconds: 1_000 },
      game_ready: { count: 1, perMilliseconds: 1_000 },
    });
    expect(limiter.allow('game_over', 0)).toBe(true);
    expect(limiter.allow('game_ready', 0)).toBe(true);
    expect(limiter.allow('game_over', 1)).toBe(false);
  });

  it('never allows a type without a limit, such as one the host sends', () => {
    const limiter = createRateLimiter();
    expect(limiter.allow('host_init', 0)).toBe(false);
    expect(limiter.allow('ad_result', 0)).toBe(false);
  });

  it('has a limit for every type a game sends, and a few saves per minute', () => {
    expect(Object.keys(MESSAGE_RATE_LIMITS).sort()).toEqual(
      [
        'sdk_hello',
        'loading_progress',
        'game_ready',
        'game_started',
        'game_paused',
        'game_resumed',
        'game_over',
        'ad_request',
        'progress_save',
        'progress_load',
        'fatal_error',
      ].sort(),
    );
    expect(MESSAGE_RATE_LIMITS.progress_save).toEqual({ count: 6, perMilliseconds: 60_000 });
  });
});
