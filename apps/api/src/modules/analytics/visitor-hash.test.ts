import { describe, expect, it } from 'vitest';

import { utcDateOf, visitorHashOf } from './visitor-hash.js';

const TAB = 'tab-0123456789abcdefghij';
const MONDAY_SALT = 'aa'.repeat(32);
const TUESDAY_SALT = 'bb'.repeat(32);

describe('visitorHashOf', () => {
  it('gives one tab the same hash all day, as 64 hex characters', () => {
    expect(visitorHashOf(TAB, MONDAY_SALT)).toBe(visitorHashOf(TAB, MONDAY_SALT));
    expect(visitorHashOf(TAB, MONDAY_SALT)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes with the daily salt, so two days cannot be joined', () => {
    expect(visitorHashOf(TAB, MONDAY_SALT)).not.toBe(visitorHashOf(TAB, TUESDAY_SALT));
  });

  it('tells two tabs apart and never contains the tab id', () => {
    const hash = visitorHashOf(TAB, MONDAY_SALT);
    expect(hash).not.toBe(visitorHashOf('tab-other-0123456789abc', MONDAY_SALT));
    expect(hash).not.toContain(TAB);
  });
});

describe('utcDateOf', () => {
  it('uses the UTC day, whatever the local time zone', () => {
    expect(utcDateOf(new Date('2026-12-17T23:59:59.999Z'))).toBe('2026-12-17');
    expect(utcDateOf(new Date('2026-12-18T00:00:00.000Z'))).toBe('2026-12-18');
  });
});
