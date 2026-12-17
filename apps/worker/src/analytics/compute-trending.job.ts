/**
 * `compute-trending` (P7-BE-06, kyp/backend/analytics.md section 8): every 30 minutes, recalculates every
 * published game's `trending_score` and `popularity_score` from the daily summaries, gives `HOT` to the top
 * `hotBadgeTopCount` by trending score and `TOP` to the top `topBadgeTopCount` by popularity score, and then
 * asks the API to clear its cached lists and refresh the website.
 *
 * Only `PUBLISHED`, not disabled games outside the bin are scored; every other game is set back to zero and
 * no badge. Only rows that change are written. `updated_at` is not touched: a score is not an edit.
 */
import { sql, type DatabaseClient } from '@zappyo/database';
import { COMPUTE_TRENDING } from '@zappyo/validation';
import { z } from 'zod';

import { defineJob } from '../common/define-job.js';
import { readSettings } from '../common/settings.js';
import { addDays, utcDateOf } from './event-partitions.js';
import { popularityScoreOf, topIdsOf, trendingScoreOf, type GameDay } from './scores.js';

const count = z.union([z.bigint(), z.number()]).transform(Number);
const GameDayRowSchema = z.object({
  gameId: z.string(),
  statDate: z.date(),
  uniqueVisitors: count,
  loadedVisitors: count,
  favoritesAdded: count,
  likes: count,
  dislikes: count,
});

export interface GameScores {
  id: string;
  trendingScore: number;
  popularityScore: number;
  hasHotBadge: boolean;
  hasTopBadge: boolean;
}

/** The scores and badges of the public games, from their days (`daysAgo` 0 = today). */
export function scoreGames(
  gameIds: readonly string[],
  daysByGame: ReadonlyMap<string, GameDay[]>,
  settings: Parameters<typeof trendingScoreOf>[1] & {
    hotBadgeTopCount: number;
    topBadgeTopCount: number;
  },
): GameScores[] {
  const trending = new Map<string, number>();
  const popularity = new Map<string, number>();
  for (const id of gameIds) {
    const days = daysByGame.get(id) ?? [];
    trending.set(id, trendingScoreOf(days, settings));
    popularity.set(id, popularityScoreOf(days, settings));
  }
  const hot = topIdsOf(trending, settings.hotBadgeTopCount);
  const top = topIdsOf(popularity, settings.topBadgeTopCount);
  return gameIds.map((id) => ({
    id,
    trendingScore: trending.get(id) ?? 0,
    popularityScore: popularity.get(id) ?? 0,
    hasHotBadge: hot.has(id),
    hasTopBadge: top.has(id),
  }));
}

/** Writes the scores of the public games and clears every other game's; returns the rows changed. */
async function saveScores(
  database: DatabaseClient,
  scores: readonly GameScores[],
): Promise<number> {
  const scored = await database.$executeRaw(sql`
    UPDATE games g
    SET trending_score = s."trendingScore", popularity_score = s."popularityScore",
      has_hot_badge = s."hasHotBadge", has_top_badge = s."hasTopBadge"
    FROM jsonb_to_recordset(${JSON.stringify(scores)}::jsonb) AS s(
      id uuid, "trendingScore" float8, "popularityScore" float8, "hasHotBadge" boolean,
      "hasTopBadge" boolean)
    WHERE g.id = s.id
      AND (g.trending_score, g.popularity_score, g.has_hot_badge, g.has_top_badge)
        IS DISTINCT FROM (s."trendingScore", s."popularityScore", s."hasHotBadge", s."hasTopBadge")`);
  const cleared = await database.$executeRaw(sql`
    UPDATE games
    SET trending_score = 0, popularity_score = 0, has_hot_badge = false, has_top_badge = false
    WHERE NOT (id = ANY(${scores.map((score) => score.id)}::uuid[]))
      AND (trending_score <> 0 OR popularity_score <> 0 OR has_hot_badge OR has_top_badge)`);
  return scored + cleared;
}

export const computeTrendingJob = defineJob(
  COMPUTE_TRENDING,
  async (_payload, { database, internalApi, now, logger, signal }) => {
    const settings = await readSettings(database, 'analytics');
    const today = utcDateOf(now());
    const windowDays = Math.max(settings.trendingWindowDays, settings.popularWindowDays);
    const games = await database.game.findMany({
      where: { status: 'PUBLISHED', isDisabled: false, deletedAt: null },
      select: { id: true },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    });
    const rows = await database.$queryRaw<unknown[]>(sql`
      SELECT game_id AS "gameId", stat_date AS "statDate",
        sum(unique_visitors)::bigint AS "uniqueVisitors",
        sum(loaded_visitors)::bigint AS "loadedVisitors",
        sum(favorites_added)::bigint AS "favoritesAdded",
        sum(likes)::bigint AS likes,
        sum(dislikes)::bigint AS dislikes
      FROM game_daily_statistics
      WHERE stat_date BETWEEN ${addDays(today, 1 - windowDays)}::date AND ${today}::date
      GROUP BY game_id, stat_date`);
    const daysByGame = new Map<string, GameDay[]>();
    for (const row of z.array(GameDayRowSchema).parse(rows)) {
      const daysAgo = Math.round((Date.parse(today) - row.statDate.getTime()) / 86_400_000);
      const days = daysByGame.get(row.gameId) ?? [];
      days.push({ daysAgo, ...row });
      daysByGame.set(row.gameId, days);
    }
    const scores = scoreGames(
      games.map((game) => game.id),
      daysByGame,
      settings,
    );
    const changed = await saveScores(database, scores);
    logger.info(
      {
        games: scores.length,
        changed,
        hot: scores.filter((score) => score.hasHotBadge).length,
        top: scores.filter((score) => score.hasTopBadge).length,
      },
      'game scores computed',
    );
    await internalApi.refreshGameRankings(signal);
  },
);
