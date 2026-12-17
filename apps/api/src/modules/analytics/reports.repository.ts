/**
 * Database reads of the analytics reports (P7-BE-07). Every query reads the daily summary tables only, never
 * the raw events (kyp/backend/analytics.md section 7). Sums come back as JavaScript numbers: a summed count
 * reaches 2^53 long after the tables would.
 */
import { sql, type DatabaseClient, type Sql } from '@zappyo/database';
import {
  engineOf,
  GameTypeSchema,
  IntegrationMethodSchema,
  type AnalyticsCountry,
  type AnalyticsGameRef,
  type DeviceClass,
  type GameType,
  type TrafficSource,
} from '@zappyo/validation';
import { z } from 'zod';

/** The filters every report shares; each is optional (analytics.md section 7). */
export interface ReportFilters {
  from: string;
  to: string;
  gameId?: string | undefined;
  categoryId?: string | undefined;
  device?: DeviceClass | undefined;
  country?: AnalyticsCountry | undefined;
  trafficSource?: TrafficSource | undefined;
  gameType?: GameType | undefined;
}

/** What a report row is split by: a day, a device class, a traffic source, or nothing (one row). */
export type ReportGrouping = 'day' | 'device' | 'trafficSource' | 'none';

const sum = z.union([z.bigint(), z.number(), z.string()]).transform(Number);

/** The sums of `game_daily_statistics` one report row needs. */
const GameSumsSchema = z.object({
  pageViews: sum,
  uniqueVisitors: sum,
  playerLoads: sum,
  launchAttempts: sum,
  successfulLoads: sum,
  successfulLoadsSdkReady: sum,
  failedLoads: sum,
  failedLoadsTimeout: sum,
  failedLoadsFrameFailed: sum,
  failedLoadsGameError: sum,
  loadTimeMsSum: sum,
  loadTimeCount: sum,
  sessions: sum,
  sessionSeconds: sum,
  gameStarts: sum,
  gameOvers: sum,
  favoritesAdded: sum,
  likes: sum,
  dislikes: sum,
});
export type GameSums = z.infer<typeof GameSumsSchema>;

/** The sums of `site_daily_statistics`: the whole site's page views, visitors and searches. */
const SiteSumsSchema = z.object({ pageViews: sum, uniqueVisitors: sum, searches: sum });
export type SiteSums = z.infer<typeof SiteSumsSchema>;

const KeyedGameSumsSchema = GameSumsSchema.extend({ key: z.string() });
const KeyedSiteSumsSchema = SiteSumsSchema.extend({ key: z.string() });

const GameRefRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  gameType: GameTypeSchema.nullable(),
  integrationMethod: IntegrationMethodSchema,
});

const GamePageRowSchema = GameSumsSchema.extend({ game: GameRefRowSchema, total: sum });

const CategoryRowSchema = GameSumsSchema.extend({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  categoryViews: sum,
});
export type CategorySums = z.infer<typeof CategoryRowSchema>;

const SearchTermRowSchema = z.object({
  query: z.string(),
  searches: sum,
  zeroResultSearches: sum,
});
export type SearchTermSums = z.infer<typeof SearchTermRowSchema>;

/** The columns summed for `GameSums`, on `game_daily_statistics` as `s`. */
const GAME_SUMS = sql`
  COALESCE(SUM(s.page_views), 0)::bigint AS "pageViews",
  COALESCE(SUM(s.unique_visitors), 0)::bigint AS "uniqueVisitors",
  COALESCE(SUM(s.player_loads), 0)::bigint AS "playerLoads",
  COALESCE(SUM(s.launch_attempts), 0)::bigint AS "launchAttempts",
  COALESCE(SUM(s.successful_loads), 0)::bigint AS "successfulLoads",
  COALESCE(SUM(s.successful_loads_sdk_ready), 0)::bigint AS "successfulLoadsSdkReady",
  COALESCE(SUM(s.failed_loads), 0)::bigint AS "failedLoads",
  COALESCE(SUM(s.failed_loads_timeout), 0)::bigint AS "failedLoadsTimeout",
  COALESCE(SUM(s.failed_loads_frame_failed), 0)::bigint AS "failedLoadsFrameFailed",
  COALESCE(SUM(s.failed_loads_game_error), 0)::bigint AS "failedLoadsGameError",
  COALESCE(SUM(s.load_time_ms_sum), 0)::bigint AS "loadTimeMsSum",
  COALESCE(SUM(s.load_time_count), 0)::bigint AS "loadTimeCount",
  COALESCE(SUM(s.sessions), 0)::bigint AS sessions,
  COALESCE(SUM(s.session_seconds_sum), 0)::bigint AS "sessionSeconds",
  COALESCE(SUM(s.game_starts), 0)::bigint AS "gameStarts",
  COALESCE(SUM(s.game_overs), 0)::bigint AS "gameOvers",
  COALESCE(SUM(s.favorites_added), 0)::bigint AS "favoritesAdded",
  COALESCE(SUM(s.likes), 0)::bigint AS likes,
  COALESCE(SUM(s.dislikes), 0)::bigint AS dislikes`;

/** A game's type as the reports show it: the detected type, else its method's usual kind (`engineOf`). */
const GAME_TYPE_OF_G = sql`COALESCE(g.game_type::text, CASE g.integration_method
  WHEN 'EXTERNAL_URL' THEN 'EXTERNAL_IFRAME' WHEN 'CUSTOM' THEN 'CUSTOM' ELSE 'HTML5' END)`;

const NONE = sql``;

/** The conditions on one summary table aliased `s`: the range and the visit filters. */
function visitFilterOf(filters: ReportFilters): Sql {
  return sql`s.stat_date BETWEEN ${filters.from}::date AND ${filters.to}::date
    ${filters.device === undefined ? NONE : sql`AND s.device = ${filters.device}::analytics_device`}
    ${filters.country === undefined ? NONE : sql`AND s.country = ${filters.country}`}
    ${
      filters.trafficSource === undefined
        ? NONE
        : sql`AND s.traffic_source = ${filters.trafficSource}::traffic_source`
    }`;
}

/** The conditions on `game_daily_statistics s JOIN games g`: every filter. */
function gameFilterOf(filters: ReportFilters): Sql {
  return sql`${visitFilterOf(filters)}
    ${filters.gameId === undefined ? NONE : sql`AND s.game_id = ${filters.gameId}::uuid`}
    ${
      filters.categoryId === undefined
        ? NONE
        : sql`AND EXISTS (SELECT 1 FROM game_categories gc
            WHERE gc.game_id = s.game_id AND gc.category_id = ${filters.categoryId}::uuid)`
    }
    ${filters.gameType === undefined ? NONE : sql`AND ${GAME_TYPE_OF_G} = ${filters.gameType}`}`;
}

const GROUP_KEYS: Record<ReportGrouping, Sql> = {
  day: sql`to_char(s.stat_date, 'YYYY-MM-DD')`,
  device: sql`s.device::text`,
  trafficSource: sql`s.traffic_source::text`,
  none: sql`'all'`,
};

/** What the per-game report can be sorted by, as SQL over the grouped columns. */
const GAME_SORT_COLUMNS = {
  pageViews: sql`"pageViews"`,
  estimatedVisitors: sql`"uniqueVisitors"`,
  launchAttempts: sql`"launchAttempts"`,
  successfulLoads: sql`"successfulLoads"`,
  failedLoads: sql`"failedLoads"`,
  failureRate: sql`("failedLoads"::float8 / NULLIF("launchAttempts", 0))`,
  averageLoadMs: sql`("loadTimeMsSum"::float8 / NULLIF("loadTimeCount", 0))`,
  sessions: sql`sessions`,
  favoritesAdded: sql`"favoritesAdded"`,
  likes: sql`likes`,
  title: sql`lower(g_title)`,
} as const;
export type GameSortField = keyof typeof GAME_SORT_COLUMNS;

export function gameRefOf(row: z.infer<typeof GameRefRowSchema>): AnalyticsGameRef {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    gameType: engineOf(row.gameType, row.integrationMethod),
  };
}

export interface AnalyticsReportsRepository {
  /** `game_daily_statistics` summed per group, with every filter. A group without rows is missing. */
  sumGames(filters: ReportFilters, grouping: ReportGrouping): Promise<Map<string, GameSums>>;
  /** `site_daily_statistics` summed per group, with the range and the visit filters only. */
  sumSite(filters: ReportFilters, grouping: ReportGrouping): Promise<Map<string, SiteSums>>;
  /** One page of games with numbers in the range, sorted on the server. */
  pageOfGames(
    filters: ReportFilters,
    sort: { field: GameSortField; direction: 'asc' | 'desc' },
    window: { skip: number; take: number },
  ): Promise<{ items: Array<GameSums & { game: AnalyticsGameRef }>; total: number }>;
  findGame(gameId: string): Promise<AnalyticsGameRef | null>;
  /** Every category with views or game numbers in the range, busiest first. */
  sumCategories(filters: ReportFilters): Promise<CategorySums[]>;
  /** The most searched terms (`zeroResultsOnly`: only those that found nothing, most such first). */
  searchTerms(
    range: { from: string; to: string },
    limit: number,
    zeroResultsOnly: boolean,
  ): Promise<SearchTermSums[]>;
  /** Every search in the range. */
  totalSearches(range: { from: string; to: string }): Promise<number>;
}

export function createAnalyticsReportsRepository(
  database: DatabaseClient,
): AnalyticsReportsRepository {
  return {
    async sumGames(filters, grouping) {
      const rows = await database.$queryRaw<unknown[]>(sql`
        SELECT ${GROUP_KEYS[grouping]} AS key, ${GAME_SUMS}
        FROM game_daily_statistics s JOIN games g ON g.id = s.game_id
        WHERE ${gameFilterOf(filters)}
        GROUP BY 1`);
      const parsed = z.array(KeyedGameSumsSchema).parse(rows);
      return new Map(parsed.map(({ key, ...sums }) => [key, sums]));
    },

    async sumSite(filters, grouping) {
      const rows = await database.$queryRaw<unknown[]>(sql`
        SELECT ${GROUP_KEYS[grouping]} AS key,
          COALESCE(SUM(s.page_views), 0)::bigint AS "pageViews",
          COALESCE(SUM(s.unique_visitors), 0)::bigint AS "uniqueVisitors",
          COALESCE(SUM(s.searches), 0)::bigint AS searches
        FROM site_daily_statistics s
        WHERE ${visitFilterOf(filters)}
        GROUP BY 1`);
      const parsed = z.array(KeyedSiteSumsSchema).parse(rows);
      return new Map(parsed.map(({ key, ...sums }) => [key, sums]));
    },

    async pageOfGames(filters, sort, window) {
      const direction = sort.direction === 'desc' ? sql`DESC NULLS LAST` : sql`ASC NULLS LAST`;
      const rows = await database.$queryRaw<unknown[]>(sql`
        WITH per_game AS (
          SELECT s.game_id, min(g.title) AS g_title, ${GAME_SUMS}
          FROM game_daily_statistics s JOIN games g ON g.id = s.game_id
          WHERE ${gameFilterOf(filters)}
          GROUP BY s.game_id
        )
        SELECT per_game.*, count(*) OVER () AS total,
          json_build_object('id', g.id, 'title', g.title, 'slug', g.slug,
            'gameType', g.game_type, 'integrationMethod', g.integration_method) AS game
        FROM per_game JOIN games g ON g.id = per_game.game_id
        ORDER BY ${GAME_SORT_COLUMNS[sort.field]} ${direction}, lower(g.title) ASC, g.id ASC
        OFFSET ${window.skip} LIMIT ${window.take}`);
      const parsed = z.array(GamePageRowSchema).parse(rows);
      if (parsed.length === 0 && window.skip > 0) {
        // Past the last page: the count still answers.
        const [counted] = await database.$queryRaw<Array<{ total: bigint }>>(sql`
          SELECT count(DISTINCT s.game_id) AS total
          FROM game_daily_statistics s JOIN games g ON g.id = s.game_id
          WHERE ${gameFilterOf(filters)}`);
        return { items: [], total: Number(counted?.total ?? 0) };
      }
      return {
        items: parsed.map(({ game, total: _total, ...sums }) => ({
          ...sums,
          game: gameRefOf(game),
        })),
        total: parsed[0]?.total ?? 0,
      };
    },

    async findGame(gameId) {
      const row = await database.game.findUnique({
        where: { id: gameId },
        select: { id: true, title: true, slug: true, gameType: true, integrationMethod: true },
      });
      return row === null ? null : gameRefOf(row);
    },

    async sumCategories(filters) {
      const gameFilters = { ...filters, categoryId: undefined };
      const rows = await database.$queryRaw<unknown[]>(sql`
        WITH game_numbers AS (
          SELECT gc.category_id, ${GAME_SUMS}
          FROM game_daily_statistics s
            JOIN games g ON g.id = s.game_id
            JOIN game_categories gc ON gc.game_id = s.game_id
          WHERE ${gameFilterOf(gameFilters)}
          GROUP BY gc.category_id
        ),
        views AS (
          SELECT s.category_id, COALESCE(SUM(s.category_views), 0)::bigint AS category_views
          FROM category_daily_statistics s
          WHERE ${visitFilterOf(filters)}
          GROUP BY s.category_id
        )
        SELECT c.id, c.name, c.slug, COALESCE(views.category_views, 0)::bigint AS "categoryViews",
          game_numbers.*
        FROM categories c
          LEFT JOIN game_numbers ON game_numbers.category_id = c.id
          LEFT JOIN views ON views.category_id = c.id
        WHERE (game_numbers.category_id IS NOT NULL OR views.category_id IS NOT NULL)
          ${filters.categoryId === undefined ? NONE : sql`AND c.id = ${filters.categoryId}::uuid`}
        ORDER BY COALESCE(game_numbers."launchAttempts", 0) + COALESCE(views.category_views, 0) DESC,
          lower(c.name) ASC, c.id ASC`);
      // A category with views but no game numbers has nulls there: they are zeros.
      const zeros = Object.fromEntries(Object.keys(GameSumsSchema.shape).map((name) => [name, 0]));
      const withZeros = rows.map((row) =>
        Object.fromEntries(
          Object.entries(z.record(z.string(), z.unknown()).parse(row)).map(([name, value]) => [
            name,
            value ?? zeros[name] ?? null,
          ]),
        ),
      );
      return z.array(CategoryRowSchema).parse(withZeros);
    },

    async searchTerms(range, limit, zeroResultsOnly) {
      const rows = await database.$queryRaw<unknown[]>(sql`
        SELECT normalized_query AS query,
          SUM(searches)::bigint AS searches,
          SUM(zero_result_searches)::bigint AS "zeroResultSearches"
        FROM search_query_daily_statistics
        WHERE stat_date BETWEEN ${range.from}::date AND ${range.to}::date
          ${zeroResultsOnly ? sql`AND zero_result_searches > 0` : NONE}
        GROUP BY normalized_query
        ORDER BY ${zeroResultsOnly ? sql`"zeroResultSearches"` : sql`searches`} DESC, query ASC
        LIMIT ${limit}`);
      return z.array(SearchTermRowSchema).parse(rows);
    },

    async totalSearches(range) {
      const [row] = await database.$queryRaw<Array<{ total: bigint }>>(sql`
        SELECT COALESCE(SUM(searches), 0)::bigint AS total
        FROM site_daily_statistics
        WHERE stat_date BETWEEN ${range.from}::date AND ${range.to}::date`);
      return Number(row?.total ?? 0);
    },
  };
}
