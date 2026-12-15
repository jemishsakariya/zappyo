import { describe, expect, it } from 'vitest';

import { formatCompactCount, formatCount, formatDate, formatRelativeDate } from './format';

describe('formatCompactCount', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1_000, '1K'],
    [1_250, '1.3K'],
    [133_000, '133K'],
    [999_999, '1M'],
    [1_000_000, '1M'],
    [4_900_000, '4.9M'],
    [2_000_000_000, '2B'],
  ])('writes %d as %s', (count, text) => {
    expect(formatCompactCount(count)).toBe(text);
  });
});

describe('formatCount', () => {
  it('groups thousands', () => {
    expect(formatCount(1_234_567)).toBe('1,234,567');
  });
});

describe('formatDate', () => {
  it('writes the UTC date, whatever the time zone of the machine', () => {
    expect(formatDate('2026-12-01T23:30:00.000Z')).toBe('Dec 1, 2026');
    expect(formatDate('2026-01-01T00:00:00.000Z')).toBe('Jan 1, 2026');
  });
});

describe('formatRelativeDate', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');

  it.each([
    ['2026-12-15T11:59:30.000Z', 'just now'],
    ['2026-12-15T12:00:30.000Z', 'just now'],
    ['2026-12-15T11:58:00.000Z', '2 minutes ago'],
    ['2026-12-15T09:00:00.000Z', '3 hours ago'],
    ['2026-12-14T12:00:00.000Z', 'yesterday'],
    ['2026-12-12T12:00:00.000Z', '3 days ago'],
    ['2026-12-08T12:00:00.000Z', 'last week'],
    ['2026-10-15T12:00:00.000Z', '2 months ago'],
    ['2024-12-01T12:00:00.000Z', '2 years ago'],
  ])('writes %s as %s', (iso, text) => {
    expect(formatRelativeDate(iso, now)).toBe(text);
  });
});
