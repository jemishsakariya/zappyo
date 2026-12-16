import { describe, expect, it } from 'vitest';

import { createAdFrequencyLimit } from './ad-frequency.js';

/** A limit on a clock the test moves by hand. */
function setUp(minSeconds: number, maxPerSession: number) {
  let time = 1_000_000;
  const limit = createAdFrequencyLimit({ minSeconds, maxPerSession, now: () => time });
  return {
    limit,
    advanceSeconds: (seconds: number) => {
      time += seconds * 1000;
    },
  };
}

describe('createAdFrequencyLimit', () => {
  it('allows the first interstitial of a visit', () => {
    expect(setUp(180, 6).limit.check()).toBe('ok');
  });

  it('asks for the minimum gap after a shown interstitial, to the millisecond', () => {
    const { limit, advanceSeconds } = setUp(180, 6);
    limit.record();
    expect(limit.check()).toBe('too-soon');
    advanceSeconds(179.999);
    expect(limit.check()).toBe('too-soon');
    advanceSeconds(0.001);
    expect(limit.check()).toBe('ok');
  });

  it('stops at the visit’s maximum, however long the wait', () => {
    const { limit, advanceSeconds } = setUp(60, 2);
    limit.record();
    advanceSeconds(60);
    limit.record();
    advanceSeconds(10_000);
    expect(limit.check()).toBe('session-limit');
  });

  it('allows none when the maximum is 0', () => {
    expect(setUp(60, 0).limit.check()).toBe('session-limit');
  });

  it('changes nothing when checked', () => {
    const { limit } = setUp(60, 1);
    limit.check();
    limit.check();
    expect(limit.check()).toBe('ok');
  });

  it('reads the system time when no clock is given', () => {
    const limit = createAdFrequencyLimit({ minSeconds: 60, maxPerSession: 3 });
    limit.record();
    expect(limit.check()).toBe('too-soon');
  });
});
