import { describe, expect, it } from 'vitest';

import {
  lastDaysRange,
  modeLabel,
  modeOf,
  rangeFromSearch,
  rangeProblem,
  rangeText,
  searchWithRange,
} from './date-range';

const NOW = new Date('2026-12-16T12:00:00.000Z');

describe('the report date range', () => {
  it('makes the presets from today, both ends counted', () => {
    expect(lastDaysRange(NOW, 7)).toEqual({ from: '2026-12-10', to: '2026-12-16' });
    expect(lastDaysRange(NOW, 30)).toEqual({ from: '2026-11-17', to: '2026-12-16' });
    expect(lastDaysRange(NOW, 90)).toEqual({ from: '2026-09-18', to: '2026-12-16' });
  });

  it('names a preset range, and anything else as custom dates', () => {
    expect(modeOf({ from: '2026-12-10', to: '2026-12-16' }, NOW)).toBe(7);
    expect(modeOf({ from: '2026-09-18', to: '2026-12-16' }, NOW)).toBe(90);
    expect(modeOf({ from: '2026-12-10', to: '2026-12-15' }, NOW)).toBe('custom');
    expect(modeLabel(30)).toBe('Last 30 days');
    expect(modeLabel('custom')).toBe('Custom dates');
  });

  it('refuses the ranges the API refuses, with its words', () => {
    expect(rangeProblem('2026-12-16', '2026-12-01')).toBe('The start must not be after the end.');
    expect(rangeProblem('2025-12-01', '2026-12-02')).toBe('Choose at most 366 days.');
    expect(rangeProblem('2025-12-01', '2026-12-01')).toBeNull();
    expect(rangeProblem('', '2026-12-01')).toBe('Choose both dates.');
    expect(rangeProblem('2026-02-30', '2026-03-01')).toBe('Choose both dates.');
    expect(rangeProblem('2026-12-01', '2026-12-01')).toBeNull();
  });

  it('reads the range from the address, and falls back to the default for a broken one', () => {
    expect(rangeFromSearch(new URLSearchParams('from=2026-12-01&to=2026-12-05'), NOW)).toEqual({
      from: '2026-12-01',
      to: '2026-12-05',
    });
    const fallback = { from: '2026-11-17', to: '2026-12-16' };
    expect(rangeFromSearch(new URLSearchParams(''), NOW)).toEqual(fallback);
    expect(rangeFromSearch(new URLSearchParams('from=2024-01-01&to=2026-12-05'), NOW)).toEqual(
      fallback,
    );
    expect(rangeFromSearch(new URLSearchParams('from=soon&to=2026-12-05'), NOW)).toEqual(fallback);
    expect(rangeFromSearch(new URLSearchParams(''), NOW, 7)).toEqual({
      from: '2026-12-10',
      to: '2026-12-16',
    });
  });

  it('writes the range into the address, keeps the filters and starts again on page 1', () => {
    expect(
      searchWithRange('device=MOBILE&page=3&from=2026-01-01&to=2026-01-02', {
        from: '2026-12-01',
        to: '2026-12-16',
      }),
    ).toBe('device=MOBILE&from=2026-12-01&to=2026-12-16');
    expect(rangeText({ from: '2026-12-01', to: '2026-12-16' })).toBe('1 Dec 2026 to 16 Dec 2026');
  });
});
