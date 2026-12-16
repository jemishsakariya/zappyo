import { describe, expect, it } from 'vitest';

import { formatFileSize, formatWaitingTime } from './format';

describe('formatFileSize', () => {
  it('counts small sizes in bytes', () => {
    expect(formatFileSize(0)).toBe('0 bytes');
    expect(formatFileSize(1)).toBe('1 byte');
    expect(formatFileSize(1023)).toBe('1023 bytes');
  });

  it('uses 1024s and at most one decimal', () => {
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(50 * 1024 * 1024)).toBe('50 MB');
    expect(formatFileSize(1024 * 1024 * 1024 * 2.25)).toBe('2.3 GB');
    expect(formatFileSize(1024 ** 5)).toBe('1,024 TB');
  });

  it('moves to the next unit when rounding reaches it', () => {
    expect(formatFileSize(1024 * 1024 - 1)).toBe('1 MB');
    expect(formatFileSize(1023)).toBe('1023 bytes');
  });
});

describe('formatWaitingTime', () => {
  const now = Date.parse('2026-12-16T12:00:00.000Z');
  const ago = (milliseconds: number): string => new Date(now - milliseconds).toISOString();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it('says under a minute for something that just arrived', () => {
    expect(formatWaitingTime(ago(0), now)).toBe('under a minute');
    expect(formatWaitingTime(ago(MINUTE - 1), now)).toBe('under a minute');
  });

  it('uses the largest whole unit, rounded down, with one or many', () => {
    expect(formatWaitingTime(ago(MINUTE), now)).toBe('1 minute');
    expect(formatWaitingTime(ago(59 * MINUTE + 59_000), now)).toBe('59 minutes');
    expect(formatWaitingTime(ago(HOUR), now)).toBe('1 hour');
    expect(formatWaitingTime(ago(23 * HOUR + 59 * MINUTE), now)).toBe('23 hours');
    expect(formatWaitingTime(ago(DAY), now)).toBe('1 day');
    expect(formatWaitingTime(ago(3 * DAY + 23 * HOUR), now)).toBe('3 days');
    expect(formatWaitingTime(ago(1200 * DAY), now)).toBe('1,200 days');
  });

  it('takes a Date too and treats a time in the future as just now', () => {
    expect(formatWaitingTime(new Date(now - 2 * DAY), now)).toBe('2 days');
    expect(formatWaitingTime(new Date(now + 5 * MINUTE), now)).toBe('under a minute');
  });

  it('gives null for a value that is not a date', () => {
    expect(formatWaitingTime('not a date', now)).toBeNull();
    expect(formatWaitingTime(new Date(Number.NaN), now)).toBeNull();
  });
});
