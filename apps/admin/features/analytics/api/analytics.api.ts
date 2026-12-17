import {
  AnalyticsCategoriesReportSchema,
  AnalyticsDevicesReportSchema,
  AnalyticsGameReportSchema,
  AnalyticsGameRowSchema,
  AnalyticsOverviewSchema,
  AnalyticsSearchQueriesReportSchema,
  AnalyticsTrafficSourcesReportSchema,
  type AnalyticsCategoriesReport,
  type AnalyticsDevicesReport,
  type AnalyticsGameQuery,
  type AnalyticsGameReport,
  type AnalyticsGameRow,
  type AnalyticsGamesQuery,
  type AnalyticsOverview,
  type AnalyticsReportQuery,
  type AnalyticsSearchQueriesQuery,
  type AnalyticsSearchQueriesReport,
  type AnalyticsTrafficSourcesReport,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the analytics reports, `GET /v1/admin/analytics/…` (kyp/backend/api-design.md, analytics).
 * Every route needs `analytics.view` and reads only the daily summaries. No React here: the hooks are in
 * analytics.queries.ts.
 */

function withSignal(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}

/** `GET /analytics/overview`: the totals for the range and one row per day. */
export function getAnalyticsOverview(
  query: AnalyticsReportQuery,
  signal?: AbortSignal,
): Promise<AnalyticsOverview> {
  return apiClient.get('/analytics/overview', AnalyticsOverviewSchema, {
    query,
    ...withSignal(signal),
  });
}

/** `GET /analytics/games`: one page of games, sorted on the server. */
export function listAnalyticsGames(
  query: AnalyticsGamesQuery,
  signal?: AbortSignal,
): Promise<ListResult<AnalyticsGameRow>> {
  return apiClient.list('/analytics/games', AnalyticsGameRowSchema, {
    query,
    ...withSignal(signal),
  });
}

/** `GET /analytics/games/{gameId}`: one game's totals and days. */
export function getAnalyticsGame(
  gameId: string,
  query: AnalyticsGameQuery,
  signal?: AbortSignal,
): Promise<AnalyticsGameReport> {
  return apiClient.get(
    `/analytics/games/${encodeURIComponent(gameId)}`,
    AnalyticsGameReportSchema,
    {
      query,
      ...withSignal(signal),
    },
  );
}

/** `GET /analytics/categories`: every category with activity. */
export function getAnalyticsCategories(
  query: AnalyticsReportQuery,
  signal?: AbortSignal,
): Promise<AnalyticsCategoriesReport> {
  return apiClient.get('/analytics/categories', AnalyticsCategoriesReportSchema, {
    query,
    ...withSignal(signal),
  });
}

/** `GET /analytics/search-queries`: the top terms and those that found nothing. */
export function getAnalyticsSearchQueries(
  query: AnalyticsSearchQueriesQuery,
  signal?: AbortSignal,
): Promise<AnalyticsSearchQueriesReport> {
  return apiClient.get('/analytics/search-queries', AnalyticsSearchQueriesReportSchema, {
    query,
    ...withSignal(signal),
  });
}

/** `GET /analytics/devices`: one row per device class. */
export function getAnalyticsDevices(
  query: AnalyticsReportQuery,
  signal?: AbortSignal,
): Promise<AnalyticsDevicesReport> {
  return apiClient.get('/analytics/devices', AnalyticsDevicesReportSchema, {
    query,
    ...withSignal(signal),
  });
}

/** `GET /analytics/traffic-sources`: one row per traffic source. */
export function getAnalyticsTrafficSources(
  query: AnalyticsReportQuery,
  signal?: AbortSignal,
): Promise<AnalyticsTrafficSourcesReport> {
  return apiClient.get('/analytics/traffic-sources', AnalyticsTrafficSourcesReportSchema, {
    query,
    ...withSignal(signal),
  });
}
