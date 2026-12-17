/**
 * The analytics reports (P7-BE-07, kyp/backend/analytics.md section 7): sums of the daily summary tables
 * turned into the shared `AnalyticsMetrics`, with the derived rates worked out by `analyticsRates` (`null`
 * when there is nothing to divide by).
 *
 * Page views and visitors come from the site table while no game, category or game type filter is set (the
 * whole site's pages); with one of them set they are the chosen games' own page views and visitors.
 */
import {
  analyticsRates,
  DEVICE_CLASSES,
  parseSort,
  ANALYTICS_GAME_SORT_FIELDS,
  TRAFFIC_SOURCES,
  type AnalyticsCategoriesReport,
  type AnalyticsDevicesReport,
  type AnalyticsGameQuery,
  type AnalyticsGameReport,
  type AnalyticsGameRow,
  type AnalyticsGamesQuery,
  type AnalyticsMetrics,
  type AnalyticsOverview,
  type AnalyticsReportQuery,
  type AnalyticsSearchQueriesQuery,
  type AnalyticsSearchQueriesReport,
  type AnalyticsTrafficSourcesReport,
} from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type {
  AnalyticsReportsRepository,
  GameSums,
  ReportFilters,
  ReportGrouping,
  SiteSums,
} from './reports.repository.js';

export interface AnalyticsReportsService {
  overview(query: AnalyticsReportQuery): Promise<AnalyticsOverview>;
  games(query: AnalyticsGamesQuery): Promise<Page<AnalyticsGameRow>>;
  game(gameId: string, query: AnalyticsGameQuery): Promise<AnalyticsGameReport>;
  categories(query: AnalyticsReportQuery): Promise<AnalyticsCategoriesReport>;
  searchQueries(query: AnalyticsSearchQueriesQuery): Promise<AnalyticsSearchQueriesReport>;
  devices(query: AnalyticsReportQuery): Promise<AnalyticsDevicesReport>;
  trafficSources(query: AnalyticsReportQuery): Promise<AnalyticsTrafficSourcesReport>;
}

const ZERO_GAME_SUMS: GameSums = {
  pageViews: 0,
  uniqueVisitors: 0,
  playerLoads: 0,
  launchAttempts: 0,
  successfulLoads: 0,
  successfulLoadsSdkReady: 0,
  failedLoads: 0,
  failedLoadsTimeout: 0,
  failedLoadsFrameFailed: 0,
  failedLoadsGameError: 0,
  loadTimeMsSum: 0,
  loadTimeCount: 0,
  sessions: 0,
  sessionSeconds: 0,
  gameStarts: 0,
  gameOvers: 0,
  favoritesAdded: 0,
  likes: 0,
  dislikes: 0,
};
const ZERO_SITE_SUMS: SiteSums = { pageViews: 0, uniqueVisitors: 0, searches: 0 };

const DAY_MS = 86_400_000;

/** Every date from `from` to `to`, both included. */
export function datesOf(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
}

/** The report's metrics of game sums, with the page views and visitors of `visits`. */
export function metricsOf(
  game: GameSums,
  visits: { pageViews: number; uniqueVisitors: number },
): AnalyticsMetrics {
  return {
    pageViews: visits.pageViews,
    estimatedVisitors: visits.uniqueVisitors,
    playerLoads: game.playerLoads,
    launchAttempts: game.launchAttempts,
    successfulLoads: game.successfulLoads,
    successfulLoadsSdkReady: game.successfulLoadsSdkReady,
    failedLoads: game.failedLoads,
    failedLoadsByReason: {
      TIMEOUT: game.failedLoadsTimeout,
      FRAME_FAILED: game.failedLoadsFrameFailed,
      GAME_ERROR: game.failedLoadsGameError,
    },
    sessions: game.sessions,
    sessionSeconds: game.sessionSeconds,
    gameStarts: game.gameStarts,
    gameOvers: game.gameOvers,
    favoritesAdded: game.favoritesAdded,
    likes: game.likes,
    dislikes: game.dislikes,
    ...analyticsRates({
      launchAttempts: game.launchAttempts,
      failedLoads: game.failedLoads,
      loadTimeMsSum: game.loadTimeMsSum,
      loadTimeCount: game.loadTimeCount,
      sessions: game.sessions,
      sessionSeconds: game.sessionSeconds,
    }),
  };
}

function addSums<Sums extends Record<string, number>>(left: Sums, right: Sums): Sums {
  const total = { ...left };
  for (const name of Object.keys(right)) {
    Reflect.set(total, name, (left[name] ?? 0) + (right[name] ?? 0));
  }
  return total;
}

/** Whether a filter chooses games, so page views and visitors must be the games' own. */
function choosesGames(filters: ReportFilters): boolean {
  return (
    filters.gameId !== undefined ||
    filters.categoryId !== undefined ||
    filters.gameType !== undefined
  );
}

export function createAnalyticsReportsService({
  repository,
}: {
  repository: AnalyticsReportsRepository;
}): AnalyticsReportsService {
  /**
   * The game sums and the visits (page views, visitors, searches) of each group. Searches are `null` when the
   * filters choose games: they belong to no game.
   */
  async function sumsBy(
    filters: ReportFilters,
    grouping: ReportGrouping,
  ): Promise<(key: string) => { game: GameSums; visits: SiteSums; searches: number | null }> {
    const scoped = choosesGames(filters);
    const [games, site] = await Promise.all([
      repository.sumGames(filters, grouping),
      scoped ? Promise.resolve(null) : repository.sumSite(filters, grouping),
    ]);
    return (key) => {
      const game = games.get(key) ?? ZERO_GAME_SUMS;
      if (site === null) {
        return { game, visits: { ...game, searches: 0 }, searches: null };
      }
      const visits = site.get(key) ?? ZERO_SITE_SUMS;
      return { game, visits, searches: visits.searches };
    };
  }

  /** Days of one-or-more games; the totals add the days up. */
  async function daysOf(
    filters: ReportFilters,
  ): Promise<{ totals: AnalyticsOverview['totals']; days: AnalyticsOverview['days'] }> {
    const sumsOn = await sumsBy(filters, 'day');
    let game = ZERO_GAME_SUMS;
    let visits = ZERO_SITE_SUMS;
    let searches: number | null = null;
    const days = datesOf(filters.from, filters.to).map((date) => {
      const day = sumsOn(date);
      game = addSums(game, day.game);
      visits = addSums(visits, day.visits);
      searches = day.searches === null ? null : (searches ?? 0) + day.searches;
      return { date, ...metricsOf(day.game, day.visits), searches: day.searches };
    });
    return { totals: { ...metricsOf(game, visits), searches }, days };
  }

  return {
    async overview(query) {
      const { totals, days } = await daysOf(query);
      return { range: { from: query.from, to: query.to }, totals, days };
    },

    async games(query) {
      const sort = parseSort(query.sort, ANALYTICS_GAME_SORT_FIELDS);
      return paginate(query, async (window) => {
        const page = await repository.pageOfGames(query, sort, window);
        return {
          items: page.items.map(({ game, ...sums }) => ({ game, ...metricsOf(sums, sums) })),
          total: page.total,
        };
      });
    },

    async game(gameId, query) {
      const game = await repository.findGame(gameId);
      if (game === null) {
        throw new NotFoundError('NOT_FOUND', 'This game does not exist.');
      }
      const { totals, days } = await daysOf({ ...query, gameId });
      const { searches: _searches, ...gameTotals } = totals;
      return {
        range: { from: query.from, to: query.to },
        game,
        totals: gameTotals,
        days: days.map(({ searches: _daySearches, ...day }) => day),
      };
    },

    async categories(query) {
      const rows = await repository.sumCategories(query);
      return {
        range: { from: query.from, to: query.to },
        rows: rows.map(({ id, name, slug, categoryViews, ...sums }) => ({
          category: { id, name, slug },
          categoryViews,
          ...metricsOf(sums, sums),
        })),
      };
    },

    async searchQueries(query) {
      const range = { from: query.from, to: query.to };
      const [totalSearches, topTerms, zeroResultTerms] = await Promise.all([
        repository.totalSearches(range),
        repository.searchTerms(range, query.limit, false),
        repository.searchTerms(range, query.limit, true),
      ]);
      return { range, totalSearches, topTerms, zeroResultTerms };
    },

    async devices(query) {
      const sumsOf = await sumsBy(query, 'device');
      return {
        range: { from: query.from, to: query.to },
        rows: DEVICE_CLASSES.map((device) => {
          const { game, visits } = sumsOf(device);
          return { device, ...metricsOf(game, visits) };
        }),
      };
    },

    async trafficSources(query) {
      const sumsOf = await sumsBy(query, 'trafficSource');
      return {
        range: { from: query.from, to: query.to },
        rows: TRAFFIC_SOURCES.map((trafficSource) => {
          const { game, visits } = sumsOf(trafficSource);
          return { trafficSource, ...metricsOf(game, visits) };
        }),
      };
    },
  };
}
