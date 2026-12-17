import {
  ANALYTICS_GAME_SORT_FIELDS,
  AnalyticsCountrySchema,
  DeviceClassSchema,
  GameTypeSchema,
  IdSchema,
  PaginationQuerySchema,
  sortValues,
  TrafficSourceSchema,
  type AnalyticsGamesQuery,
  type AnalyticsReportQuery,
  type DateRange,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The analytics reports' URL (P7-AD-03, P7-AD-04): the date range (`?from&to`, the shared picker) and the
 * report filters of kyp/backend/analytics.md section 7, each read on its own so one bad value only drops
 * that filter. Every report screen shares them, so a link keeps the filters from one report to the next.
 */

/** The filters every report takes. A category or game type filters through the game. */
export const AnalyticsFiltersSchema = z.object({
  gameId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
  device: DeviceClassSchema.optional(),
  country: AnalyticsCountrySchema.optional(),
  trafficSource: TrafficSourceSchema.optional(),
  gameType: GameTypeSchema.optional(),
});
export type AnalyticsFilters = z.output<typeof AnalyticsFiltersSchema>;

/** The filter keys, in the order of the filter bar. */
export const ANALYTICS_FILTER_KEYS = [
  'gameId',
  'categoryId',
  'device',
  'country',
  'trafficSource',
  'gameType',
] as const satisfies ReadonlyArray<keyof AnalyticsFilters>;

/** The per-game report's table: the filters, a page and a sort (busiest first). */
export const AnalyticsGamesUrlSchema = PaginationQuerySchema.extend({
  ...AnalyticsFiltersSchema.shape,
  sort: z.enum(sortValues(ANALYTICS_GAME_SORT_FIELDS)).default('-launchAttempts'),
});

/** The errors report: the same table, worst failure rate first. */
export const AnalyticsErrorsUrlSchema = PaginationQuerySchema.extend({
  ...AnalyticsFiltersSchema.shape,
  sort: z.enum(sortValues(ANALYTICS_GAME_SORT_FIELDS)).default('-failureRate'),
});

/** The overview and the breakdown reports' query: the range and the filters set. */
export function reportQuery(range: DateRange, filters: AnalyticsFilters): AnalyticsReportQuery {
  return { ...range, ...filters };
}

/** The per-game report's query: the range and the table's URL state. */
export function gamesQuery(
  range: DateRange,
  params: z.output<typeof AnalyticsGamesUrlSchema>,
): AnalyticsGamesQuery {
  return { ...range, ...params };
}

/** The range just before `range`, of the same length: the stat cards' "previous period". */
export function previousRange(range: DateRange): DateRange {
  const DAY_MS = 86_400_000;
  const from = Date.parse(range.from);
  const days = Math.round((Date.parse(range.to) - from) / DAY_MS) + 1;
  const iso = (time: number): string => new Date(time).toISOString().slice(0, 10);
  return { from: iso(from - days * DAY_MS), to: iso(from - DAY_MS) };
}

/** True when a filter narrows the report to some games (searches then belong to none). */
export function filtersGames(filters: AnalyticsFilters): boolean {
  return (
    filters.gameId !== undefined ||
    filters.categoryId !== undefined ||
    filters.gameType !== undefined
  );
}
