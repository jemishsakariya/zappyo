import {
  AD_REPORT_MAX_DAYS,
  type AdReportBreakdown,
  type AdReportMetrics,
} from '@zappyo/validation';

import type { AdReportParams } from '../api/ads.api';

const DAY = 86_400_000;

/** "2026-12-16": the calendar date of a moment, in UTC as the providers report. */
function calendarDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** The report of the last `days` days, up to and including today. */
export function lastDays(now: Date, days: number, breakdown: AdReportBreakdown): AdReportParams {
  const to = now.getTime();
  return { from: calendarDate(to - (days - 1) * DAY), to: calendarDate(to), breakdown };
}

/** What is wrong with a date range, or `null` when the report can be asked for. */
export function rangeProblem(from: string, to: string): string | null {
  if (from === '' || to === '') {
    return 'Choose both dates.';
  }
  if (from > to) {
    return 'The start must not be after the end.';
  }
  if ((Date.parse(to) - Date.parse(from)) / DAY >= AD_REPORT_MAX_DAYS) {
    return `Choose at most ${String(AD_REPORT_MAX_DAYS)} days.`;
  }
  return null;
}

export const BREAKDOWN_LABELS: Record<AdReportBreakdown, string> = {
  date: 'Day',
  placement: 'Placement',
  game: 'Game',
  device: 'Device',
  country: 'Country',
};

/** A dash: the provider sent no value (a rate with nothing to divide by). Never a made-up number. */
export const NO_VALUE = '—';

export function countText(value: number): string {
  return value.toLocaleString('en-GB');
}

/** Money in micros (millionths of the currency) as the provider reported it. */
export function moneyText(micros: number | null, currency: string | null): string {
  if (micros === null) {
    return NO_VALUE;
  }
  const amount = micros / 1_000_000;
  if (currency === null) {
    return amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return amount.toLocaleString('en-GB', { style: 'currency', currency });
}

/** A share from 0 to 1 as a percentage with one decimal. */
export function percentText(share: number | null): string {
  if (share === null) {
    return NO_VALUE;
  }
  return share.toLocaleString('en-GB', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

type MetricColumn = { id: keyof AdReportMetrics; label: string };

/** The numbers each report row shows, in order. */
export const METRIC_COLUMNS: readonly MetricColumn[] = [
  { id: 'adRequests', label: 'Ad requests' },
  { id: 'impressions', label: 'Impressions' },
  { id: 'clicks', label: 'Clicks' },
  { id: 'estimatedEarningsMicros', label: 'Estimated earnings' },
  { id: 'fillRate', label: 'Fill rate' },
  { id: 'clickThroughRate', label: 'Click-through rate' },
  { id: 'cpmMicros', label: 'Earnings per 1,000 impressions' },
  { id: 'rpmMicros', label: 'Earnings per 1,000 requests' },
];

/** One number of a row, as text. */
export function metricText(
  metrics: AdReportMetrics,
  id: keyof AdReportMetrics,
  currency: string | null,
): string {
  switch (id) {
    case 'adRequests':
    case 'impressions':
    case 'clicks':
      return countText(metrics[id]);
    case 'estimatedEarningsMicros':
    case 'cpmMicros':
    case 'rpmMicros':
      return moneyText(metrics[id], currency);
    case 'fillRate':
    case 'clickThroughRate':
      return percentText(metrics[id]);
  }
}
