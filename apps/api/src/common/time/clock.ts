/**
 * The current time, passed in instead of read with `new Date()`, so tests can move time forward
 * (session expiry, lockouts, token lifetimes).
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** A clock for tests: starts at `start` and moves only when the test says so. */
export interface ManualClock extends Clock {
  advance(milliseconds: number): void;
  set(time: Date): void;
}

export function createManualClock(start: Date): ManualClock {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance: (milliseconds) => {
      current += milliseconds;
    },
    set: (time) => {
      current = time.getTime();
    },
  };
}
