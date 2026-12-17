import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type {
  AnalyticsCategoriesReport,
  AnalyticsDevicesReport,
  AnalyticsGameQuery,
  AnalyticsGameReport,
  AnalyticsGameRow,
  AnalyticsGamesQuery,
  AnalyticsOverview,
  AnalyticsReportQuery,
  AnalyticsSearchQueriesQuery,
  AnalyticsSearchQueriesReport,
  AnalyticsTrafficSourcesReport,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import {
  getAnalyticsCategories,
  getAnalyticsDevices,
  getAnalyticsGame,
  getAnalyticsOverview,
  getAnalyticsSearchQueries,
  getAnalyticsTrafficSources,
  listAnalyticsGames,
} from './analytics.api';

/**
 * Cache keys of the analytics reports (kyp/adminpanel/conventions.md section 1). Reports only read, so
 * nothing invalidates them; they refresh when the range or a filter changes.
 */
export const analyticsKeys = {
  all: ['analytics'] as const,
  overview: (query: AnalyticsReportQuery) => [...analyticsKeys.all, 'overview', query] as const,
  games: (query: AnalyticsGamesQuery) => [...analyticsKeys.all, 'games', query] as const,
  game: (gameId: string, query: AnalyticsGameQuery) =>
    [...analyticsKeys.all, 'game', gameId, query] as const,
  categories: (query: AnalyticsReportQuery) => [...analyticsKeys.all, 'categories', query] as const,
  searchQueries: (query: AnalyticsSearchQueriesQuery) =>
    [...analyticsKeys.all, 'search-queries', query] as const,
  devices: (query: AnalyticsReportQuery) => [...analyticsKeys.all, 'devices', query] as const,
  trafficSources: (query: AnalyticsReportQuery) =>
    [...analyticsKeys.all, 'traffic-sources', query] as const,
};

/** The overview's totals and days. */
export function useAnalyticsOverview(
  query: AnalyticsReportQuery,
): UseQueryResult<AnalyticsOverview> {
  return useQuery({
    queryKey: analyticsKeys.overview(query),
    queryFn: ({ signal }) => getAnalyticsOverview(query, signal),
  });
}

/** One page of the per-game report; the last page stays on screen while the next loads. */
export function useAnalyticsGames(
  query: AnalyticsGamesQuery,
): UseQueryResult<ListResult<AnalyticsGameRow>> {
  return useQuery({
    queryKey: analyticsKeys.games(query),
    queryFn: ({ signal }) => listAnalyticsGames(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** One game's report; nothing is asked while no game is named. */
export function useAnalyticsGame(
  gameId: string | undefined,
  query: AnalyticsGameQuery,
): UseQueryResult<AnalyticsGameReport> {
  return useQuery({
    queryKey: analyticsKeys.game(gameId ?? '', query),
    queryFn: ({ signal }) => getAnalyticsGame(gameId ?? '', query, signal),
    enabled: gameId !== undefined,
  });
}

/** The categories report. */
export function useAnalyticsCategories(
  query: AnalyticsReportQuery,
): UseQueryResult<AnalyticsCategoriesReport> {
  return useQuery({
    queryKey: analyticsKeys.categories(query),
    queryFn: ({ signal }) => getAnalyticsCategories(query, signal),
  });
}

/** The search terms report. */
export function useAnalyticsSearchQueries(
  query: AnalyticsSearchQueriesQuery,
): UseQueryResult<AnalyticsSearchQueriesReport> {
  return useQuery({
    queryKey: analyticsKeys.searchQueries(query),
    queryFn: ({ signal }) => getAnalyticsSearchQueries(query, signal),
  });
}

/** The devices report. */
export function useAnalyticsDevices(
  query: AnalyticsReportQuery,
): UseQueryResult<AnalyticsDevicesReport> {
  return useQuery({
    queryKey: analyticsKeys.devices(query),
    queryFn: ({ signal }) => getAnalyticsDevices(query, signal),
  });
}

/** The traffic sources report. */
export function useAnalyticsTrafficSources(
  query: AnalyticsReportQuery,
): UseQueryResult<AnalyticsTrafficSourcesReport> {
  return useQuery({
    queryKey: analyticsKeys.trafficSources(query),
    queryFn: ({ signal }) => getAnalyticsTrafficSources(query, signal),
  });
}
