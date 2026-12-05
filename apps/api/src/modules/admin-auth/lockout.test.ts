import { describe, expect, it } from 'vitest';

import { DEFAULT_LOCKOUT_POLICY, lockDurationMs } from './lockout.js';

const MINUTE_MS = 60_000;

describe('lockDurationMs', () => {
  it('starts at 15 minutes and doubles with every earlier lock', () => {
    expect(lockDurationMs(DEFAULT_LOCKOUT_POLICY, 0)).toBe(15 * MINUTE_MS);
    expect(lockDurationMs(DEFAULT_LOCKOUT_POLICY, 1)).toBe(30 * MINUTE_MS);
    expect(lockDurationMs(DEFAULT_LOCKOUT_POLICY, 2)).toBe(60 * MINUTE_MS);
  });

  it('never goes beyond 24 hours', () => {
    expect(lockDurationMs(DEFAULT_LOCKOUT_POLICY, 7)).toBe(24 * 60 * MINUTE_MS);
    expect(lockDurationMs(DEFAULT_LOCKOUT_POLICY, 50)).toBe(24 * 60 * MINUTE_MS);
  });

  it('uses the numbers of the policy it is given', () => {
    expect(lockDurationMs({ maxFailures: 3, firstLockMs: 1_000, maxLockMs: 3_000 }, 1)).toBe(2_000);
    expect(lockDurationMs({ maxFailures: 3, firstLockMs: 1_000, maxLockMs: 3_000 }, 2)).toBe(3_000);
  });
});
