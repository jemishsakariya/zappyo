import { CalendarDateSchema, dateRangeProblem, type DateRange } from '@zappyo/validation';

/*
 * The report date range (P7-AD-01): the presets of the shared `DateRangePicker` and the range kept in the
 * URL as `?from=2026-12-01&to=2026-12-30`. The range rule is the API's own (`dateRangeProblem`: `from` not
 * after `to`, at most 366 days), so the panel never asks for a report the API would refuse. Dates are
 * calendar dates in UTC, as the reports count them.
 */

/** The preset ranges, in days up to and including today. */
export const DATE_RANGE_PRESETS = [7, 30, 90] as const;
export type DateRangePreset = (typeof DATE_RANGE_PRESETS)[number];

/** What the picker shows: a preset, or dates the admin chose. */
export type DateRangeMode = DateRangePreset | 'custom';

/** The range a report opens on when the URL names none. */
export const DEFAULT_RANGE_DAYS: DateRangePreset = 30;

/** The query parameters of the range. */
export const RANGE_PARAMETERS = { from: 'from', to: 'to' } as const;

const DAY_MS = 86_400_000;

/** "2026-12-16": the UTC calendar date of a moment. */
function calendarDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** The last `days` days, up to and including today. */
export function lastDaysRange(now: Date, days: number): DateRange {
  const today = now.getTime();
  return { from: calendarDate(today - (days - 1) * DAY_MS), to: calendarDate(today) };
}

/** The preset a range is (the last 7, 30 or 90 days up to today), or `custom`. */
export function modeOf(range: DateRange, now: Date): DateRangeMode {
  const preset = DATE_RANGE_PRESETS.find((days) => {
    const presetRange = lastDaysRange(now, days);
    return presetRange.from === range.from && presetRange.to === range.to;
  });
  return preset ?? 'custom';
}

/** The words of a preset or of custom dates, for the picker and the report headings. */
export function modeLabel(mode: DateRangeMode): string {
  return mode === 'custom' ? 'Custom dates' : `Last ${String(mode)} days`;
}

/**
 * What is wrong with a range typed into the picker, or `null` when it can be asked for: both dates, then
 * the API's rule.
 */
export function rangeProblem(from: string, to: string): string | null {
  if (!CalendarDateSchema.safeParse(from).success || !CalendarDateSchema.safeParse(to).success) {
    return 'Choose both dates.';
  }
  return dateRangeProblem(from, to)?.message ?? null;
}

/**
 * The range a query string asks for. A missing, broken or refused range (a link edited by hand) falls back
 * to the last `defaultDays` days, so the report still opens.
 */
export function rangeFromSearch(
  search: URLSearchParams,
  now: Date,
  defaultDays: number = DEFAULT_RANGE_DAYS,
): DateRange {
  const from = search.get(RANGE_PARAMETERS.from) ?? '';
  const to = search.get(RANGE_PARAMETERS.to) ?? '';
  if (rangeProblem(from, to) !== null) {
    return lastDaysRange(now, defaultDays);
  }
  return { from, to };
}

/**
 * The query string with the range written in. Any `page` goes: a new range is a new report, which starts
 * on its first page. Every other parameter (filters, sort, the open drawer) stays.
 */
export function searchWithRange(search: string, range: DateRange): string {
  const next = new URLSearchParams(search);
  next.set(RANGE_PARAMETERS.from, range.from);
  next.set(RANGE_PARAMETERS.to, range.to);
  next.delete('page');
  return next.toString();
}

/** "1 Dec 2026 to 30 Dec 2026": a range in words. */
export function rangeText(range: DateRange): string {
  const format = (date: string): string =>
    new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  return `${format(range.from)} to ${format(range.to)}`;
}
