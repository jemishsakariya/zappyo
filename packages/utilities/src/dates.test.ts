import { describe, expect, it } from 'vitest';

import { formatDate } from './dates.js';

const NEW_YEAR_UTC = '2026-01-01T00:30:00.000Z';

describe('formatDate', () => {
  it('formats an ISO string in the given time zone', () => {
    expect(formatDate(NEW_YEAR_UTC, { timeZone: 'UTC' })).toBe('Jan 1, 2026');
  });

  it('respects the time zone when it changes the day', () => {
    expect(formatDate(NEW_YEAR_UTC, { timeZone: 'America/New_York' })).toBe('Dec 31, 2025');
  });

  it('adds the time when a time style is given', () => {
    expect(formatDate(NEW_YEAR_UTC, { timeZone: 'UTC', timeStyle: 'short' })).toBe(
      'Jan 1, 2026, 12:30 AM',
    );
  });

  it('accepts a Date and a timestamp', () => {
    const date = new Date(NEW_YEAR_UTC);
    expect(formatDate(date, { timeZone: 'UTC' })).toBe('Jan 1, 2026');
    expect(formatDate(date.getTime(), { timeZone: 'UTC' })).toBe('Jan 1, 2026');
  });

  it('uses the given locale', () => {
    expect(formatDate(NEW_YEAR_UTC, { timeZone: 'UTC', locale: 'de', dateStyle: 'long' })).toBe(
      '1. Januar 2026',
    );
  });

  it('returns null for a value that is not a date', () => {
    expect(formatDate('not a date')).toBeNull();
    expect(formatDate(Number.NaN)).toBeNull();
    expect(formatDate(new Date('invalid'))).toBeNull();
  });

  it('returns null for an unknown time zone instead of throwing', () => {
    expect(formatDate(NEW_YEAR_UTC, { timeZone: 'Mars/Olympus_Mons' })).toBeNull();
  });
});
