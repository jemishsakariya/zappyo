import { describe, expect, it } from 'vitest';

import {
  DATE_RANGE_MESSAGES,
  DateRangeQuerySchema,
  dateRangeProblem,
  daysInRange,
  REPORT_RANGE_MAX_DAYS,
} from './date-range.js';

describe('dateRangeProblem', () => {
  it('accepts one day and exactly 366 days, both ends counted', () => {
    expect(dateRangeProblem('2026-12-01', '2026-12-01')).toBeNull();
    expect(dateRangeProblem('2025-12-17', '2026-12-17')).toBeNull();
    expect(daysInRange('2025-12-17', '2026-12-17')).toBe(REPORT_RANGE_MAX_DAYS);
  });

  it('refuses a start after the end, on the from field', () => {
    expect(dateRangeProblem('2026-12-16', '2026-12-01')).toEqual({
      field: 'from',
      message: DATE_RANGE_MESSAGES.fromAfterTo,
    });
  });

  it('refuses more than 366 days, on the to field', () => {
    expect(dateRangeProblem('2025-12-16', '2026-12-17')).toEqual({
      field: 'to',
      message: 'Choose at most 366 days.',
    });
  });
});

describe('DateRangeQuerySchema', () => {
  it('needs two calendar dates in a valid range', () => {
    expect(DateRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-17' }).success).toBe(
      true,
    );
    expect(DateRangeQuerySchema.safeParse({ from: '2026-12-01' }).success).toBe(false);
    expect(DateRangeQuerySchema.safeParse({ from: '01/12/2026', to: '2026-12-17' }).success).toBe(
      false,
    );
    const reversed = DateRangeQuerySchema.safeParse({ from: '2026-12-17', to: '2026-12-01' });
    expect(reversed.error?.issues.map((issue) => issue.path)).toEqual([['from']]);
    const tooLong = DateRangeQuerySchema.safeParse({ from: '2024-01-01', to: '2026-12-01' });
    expect(tooLong.error?.issues.map((issue) => issue.path)).toEqual([['to']]);
  });
});
