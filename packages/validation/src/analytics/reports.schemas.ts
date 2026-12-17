/**
 * Analytics reports, `GET /v1/admin/analytics/…` (P7-BE-07; kyp/backend/analytics.md section 7). Every
 * report needs `analytics.view`, takes a date range of at most 366 days (`checkDateRange`, the rule the ad
 * reports use) and reads only the daily summary tables.
 *
 * Honest numbers: rates and averages are worked out from stored sums and counts with `analyticsRates`, and
 * are `null` when there is nothing to divide by. Visitor numbers are estimates (decision 0030 section 3): a
 * visitor is one browser tab on one day, so they are named `estimatedVisitors`.
 */
import { z } from 'zod';

import { checkDateRange, DateRangeFieldsSchema, DateRangeSchema } from '../common/date-range.js';
import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import { GameTypeSchema } from '../games/game-enums.js';
import {
  AnalyticsCountrySchema,
  DeviceClassSchema,
  TrafficSourceSchema,
} from './analytics-dimensions.js';
import { GameLoadFailureReasonSchema } from './events.schemas.js';

// ── Queries ───────────────────────────────────────────────────────────────────────────────────────────

/** The filters of analytics.md section 7, all optional. A category or game type filters through the game. */
const reportFilterFields = {
  gameId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
  device: DeviceClassSchema.optional(),
  country: AnalyticsCountrySchema.optional(),
  trafficSource: TrafficSourceSchema.optional(),
  gameType: GameTypeSchema.optional(),
};

/** `?from&to` plus every filter: the overview, the categories, devices and traffic sources reports. */
export const AnalyticsReportQuerySchema =
  DateRangeFieldsSchema.extend(reportFilterFields).superRefine(checkDateRange);

/** What the per-game report can be sorted by. */
export const ANALYTICS_GAME_SORT_FIELDS = [
  'pageViews',
  'estimatedVisitors',
  'launchAttempts',
  'successfulLoads',
  'failedLoads',
  'failureRate',
  'averageLoadMs',
  'sessions',
  'favoritesAdded',
  'likes',
  'title',
] as const;

/** `GET /v1/admin/analytics/games`: every filter, paged and sorted on the server. */
export const AnalyticsGamesQuerySchema = DateRangeFieldsSchema.extend({
  ...reportFilterFields,
  ...PaginationQuerySchema.shape,
  sort: z.enum(sortValues(ANALYTICS_GAME_SORT_FIELDS)).default('-launchAttempts'),
}).superRefine(checkDateRange);

/** `GET /v1/admin/analytics/games/{gameId}`. */
export const AnalyticsGameParamsSchema = z.object({ gameId: IdSchema });

/** One game over time: the range and the filters that do not choose games. */
export const AnalyticsGameQuerySchema = DateRangeFieldsSchema.extend({
  device: reportFilterFields.device,
  country: reportFilterFields.country,
  trafficSource: reportFilterFields.trafficSource,
}).superRefine(checkDateRange);

/** The most search terms one list of the search report holds. */
export const SEARCH_REPORT_MAX_TERMS = 100;

/** `GET /v1/admin/analytics/search-queries`: searches belong to no game, so only the range and a limit. */
export const AnalyticsSearchQueriesQuerySchema = DateRangeFieldsSchema.extend({
  limit: z.coerce.number().int().min(1).max(SEARCH_REPORT_MAX_TERMS).default(50),
}).superRefine(checkDateRange);

// ── Numbers ───────────────────────────────────────────────────────────────────────────────────────────

const count = z.number().int().min(0);

/**
 * The numbers every report row shares. Counts are summed from the daily summaries; the last three are
 * derived by `analyticsRates` and are `null` when there is nothing to divide by.
 */
export const AnalyticsMetricsSchema = z.object({
  pageViews: count,
  /** Visitors per day, summed over the days (two tabs count twice): an estimate, always labelled so. */
  estimatedVisitors: count,
  /** The player appeared on a game page (before Play). */
  playerLoads: count,
  /** The player started loading a game frame. */
  launchAttempts: count,
  /** Loads that ended ready, by either signal. */
  successfulLoads: count,
  /** Of `successfulLoads`, those the game confirmed through the SDK; the rest only loaded their frame. */
  successfulLoadsSdkReady: count,
  failedLoads: count,
  /** `failedLoads` split by reason (every reason present), for the errors report. */
  failedLoadsByReason: z.record(GameLoadFailureReasonSchema, count),
  sessions: count,
  sessionSeconds: count,
  gameStarts: count,
  gameOvers: count,
  favoritesAdded: count,
  likes: count,
  dislikes: count,
  /** `failedLoads / launchAttempts`, 0 to 1. */
  failureRate: z.number().min(0).max(1).nullable(),
  /** `load time sum / load time count`, in milliseconds. */
  averageLoadMs: z.number().min(0).nullable(),
  /** `sessionSeconds / sessions`. Without the SDK a session's length is the website's estimate. */
  averageSessionSeconds: z.number().min(0).nullable(),
});

/** The stored sums and counts the derived numbers come from. */
export interface AnalyticsCounts {
  launchAttempts: number;
  failedLoads: number;
  loadTimeMsSum: number;
  loadTimeCount: number;
  sessions: number;
  sessionSeconds: number;
}

/** The derived numbers of stored sums and counts; a zero divisor gives `null`, never a made-up number. */
export function analyticsRates(
  counts: AnalyticsCounts,
): Pick<AnalyticsMetrics, 'failureRate' | 'averageLoadMs' | 'averageSessionSeconds'> {
  const ratio = (top: number, bottom: number): number | null =>
    bottom === 0 ? null : top / bottom;
  return {
    failureRate: ratio(counts.failedLoads, counts.launchAttempts),
    averageLoadMs: ratio(counts.loadTimeMsSum, counts.loadTimeCount),
    averageSessionSeconds: ratio(counts.sessionSeconds, counts.sessions),
  };
}

/** One day of a series: every day of the range is present, a day without events has zeros. */
export const AnalyticsDaySchema = AnalyticsMetricsSchema.extend({ date: CalendarDateSchema });

// ── Responses ─────────────────────────────────────────────────────────────────────────────────────────

/** The site-wide numbers of the overview, which also has searches. */
export const AnalyticsOverviewTotalsSchema = AnalyticsMetricsSchema.extend({
  /** Searches belong to no game: `null` while a game, category or game type filter is set. */
  searches: count.nullable(),
});

/** `GET /v1/admin/analytics/overview`: totals for the range and one row per day. */
export const AnalyticsOverviewSchema = z.object({
  range: DateRangeSchema,
  totals: AnalyticsOverviewTotalsSchema,
  days: z.array(AnalyticsOverviewTotalsSchema.extend({ date: CalendarDateSchema })),
});

/** The game a report row is about. */
export const AnalyticsGameRefSchema = z.object({
  id: IdSchema,
  title: z.string(),
  slug: z.string(),
  gameType: GameTypeSchema,
});

/** One row of `GET /v1/admin/analytics/games` (a page of them, in `listOf`). */
export const AnalyticsGameRowSchema = AnalyticsMetricsSchema.extend({
  game: AnalyticsGameRefSchema,
});

/** `GET /v1/admin/analytics/games/{gameId}`: one game's totals and one row per day. */
export const AnalyticsGameReportSchema = z.object({
  range: DateRangeSchema,
  game: AnalyticsGameRefSchema,
  totals: AnalyticsMetricsSchema,
  days: z.array(AnalyticsDaySchema),
});

/**
 * One category of `GET /v1/admin/analytics/categories`: its own page views (`category_view`) and the
 * numbers of its games summed (a game in two categories counts in both).
 */
export const AnalyticsCategoryRowSchema = AnalyticsMetricsSchema.extend({
  category: z.object({ id: IdSchema, name: z.string(), slug: z.string() }),
  categoryViews: count,
});

/** `GET /v1/admin/analytics/categories`: every category with activity in the range, busiest first. */
export const AnalyticsCategoriesReportSchema = z.object({
  range: DateRangeSchema,
  rows: z.array(AnalyticsCategoryRowSchema),
});

/** One search term and how often it was searched. */
export const AnalyticsSearchTermSchema = z.object({
  query: z.string(),
  searches: count,
  /** Of those, the searches that found nothing. */
  zeroResultSearches: count,
});

/** `GET /v1/admin/analytics/search-queries`: the top terms, and the terms that found nothing. */
export const AnalyticsSearchQueriesReportSchema = z.object({
  range: DateRangeSchema,
  totalSearches: count,
  topTerms: z.array(AnalyticsSearchTermSchema).max(SEARCH_REPORT_MAX_TERMS),
  zeroResultTerms: z.array(AnalyticsSearchTermSchema).max(SEARCH_REPORT_MAX_TERMS),
});

/** `GET /v1/admin/analytics/devices`: one row per device class, every class present. */
export const AnalyticsDevicesReportSchema = z.object({
  range: DateRangeSchema,
  rows: z.array(AnalyticsMetricsSchema.extend({ device: DeviceClassSchema })),
});

/** `GET /v1/admin/analytics/traffic-sources`: one row per traffic source, every source present. */
export const AnalyticsTrafficSourcesReportSchema = z.object({
  range: DateRangeSchema,
  rows: z.array(AnalyticsMetricsSchema.extend({ trafficSource: TrafficSourceSchema })),
});

export type AnalyticsReportQuery = z.infer<typeof AnalyticsReportQuerySchema>;
export type AnalyticsGamesQuery = z.infer<typeof AnalyticsGamesQuerySchema>;
export type AnalyticsGameQuery = z.infer<typeof AnalyticsGameQuerySchema>;
export type AnalyticsSearchQueriesQuery = z.infer<typeof AnalyticsSearchQueriesQuerySchema>;
export type AnalyticsMetrics = z.infer<typeof AnalyticsMetricsSchema>;
export type AnalyticsDay = z.infer<typeof AnalyticsDaySchema>;
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;
export type AnalyticsGameRef = z.infer<typeof AnalyticsGameRefSchema>;
export type AnalyticsGameRow = z.infer<typeof AnalyticsGameRowSchema>;
export type AnalyticsGameReport = z.infer<typeof AnalyticsGameReportSchema>;
export type AnalyticsCategoryRow = z.infer<typeof AnalyticsCategoryRowSchema>;
export type AnalyticsCategoriesReport = z.infer<typeof AnalyticsCategoriesReportSchema>;
export type AnalyticsSearchTerm = z.infer<typeof AnalyticsSearchTermSchema>;
export type AnalyticsSearchQueriesReport = z.infer<typeof AnalyticsSearchQueriesReportSchema>;
export type AnalyticsDevicesReport = z.infer<typeof AnalyticsDevicesReportSchema>;
export type AnalyticsTrafficSourcesReport = z.infer<typeof AnalyticsTrafficSourcesReportSchema>;
