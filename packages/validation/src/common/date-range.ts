/**
 * A range of calendar dates for reports (`?from=2026-12-01&to=2026-12-17`), shared by the ad reports
 * (P5-BE-10), the analytics reports and the dashboard (P7-BE-07, P7-BE-08), so every report and the admin
 * panel's date pickers apply the same rule: `from` not after `to`, and at most 366 days, both ends counted.
 */
import { z } from 'zod';

import { CalendarDateSchema } from './formats.js';

/** The longest range one report may cover, in days (both ends included). */
export const REPORT_RANGE_MAX_DAYS = 366;

const DAY_MS = 86_400_000;

/** The messages of the two range rules, shown by the API (`400`) and by the panel's date pickers. */
export const DATE_RANGE_MESSAGES = {
  fromAfterTo: 'The start must not be after the end.',
  tooLong: `Choose at most ${String(REPORT_RANGE_MAX_DAYS)} days.`,
} as const;

/** One broken range rule: the field it belongs to and its message. */
export interface DateRangeProblem {
  field: 'from' | 'to';
  message: string;
}

/**
 * What is wrong with a range of two `YYYY-MM-DD` dates, or `null` when it can be asked for. Both dates must
 * already be valid calendar dates.
 */
export function dateRangeProblem(from: string, to: string): DateRangeProblem | null {
  if (from > to) {
    return { field: 'from', message: DATE_RANGE_MESSAGES.fromAfterTo };
  }
  if ((Date.parse(to) - Date.parse(from)) / DAY_MS >= REPORT_RANGE_MAX_DAYS) {
    return { field: 'to', message: DATE_RANGE_MESSAGES.tooLong };
  }
  return null;
}

/**
 * The range check as a Zod `superRefine`, for a query that has `from` and `to`. A refined object cannot be
 * extended, so each query adds its own fields first and calls this last.
 */
export function checkDateRange(
  range: { from: string; to: string },
  context: z.RefinementCtx,
): void {
  const problem = dateRangeProblem(range.from, range.to);
  if (problem !== null) {
    context.addIssue({ code: 'custom', message: problem.message, path: [problem.field] });
  }
}

/** The two fields of a range, unrefined, for queries to extend. */
export const DateRangeFieldsSchema = z.object({
  from: CalendarDateSchema,
  to: CalendarDateSchema,
});

/** `?from=&to=` alone, checked. */
export const DateRangeQuerySchema = DateRangeFieldsSchema.superRefine(checkDateRange);

/** A range as a response gives it back (the dates a report covers). */
export const DateRangeSchema = z.object({ from: CalendarDateSchema, to: CalendarDateSchema });

/** The number of days in a valid range, both ends counted (`2026-12-01` to `2026-12-01` is 1). */
export function daysInRange(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

export type DateRangeQuery = z.infer<typeof DateRangeQuerySchema>;
export type DateRange = z.infer<typeof DateRangeSchema>;
