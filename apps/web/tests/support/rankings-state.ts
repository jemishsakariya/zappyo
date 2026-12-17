/**
 * Test helpers for the calculated lists (P7-FE-07): daily statistics written straight to PostgreSQL for a
 * test's own games, as the nightly rollup would store them, and the worker's real `compute-trending` job run
 * once (`pnpm run-job`, BE-0033) to turn them into scores and badges.
 *
 * `compute-trending` scores every public game, so `snapshotRankings` keeps every game's scores and badges
 * first and `restoreRankings` writes them back: the test changes nothing but its own games.
 */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

import { withClient } from './database';
import { uuidV7 } from './game-state';

const run = promisify(execFile);
const WORKER_FOLDER = path.join(import.meta.dirname, '../../../worker');

/** One game's numbers for one UTC day. */
export type StatisticsDay = {
  gameId: string;
  /** 0 for today (UTC), 1 for yesterday, … */
  daysAgo: number;
  uniqueVisitors: number;
  /** Visitors with a successful load: what popularity counts. */
  loadedVisitors: number;
};

function utcDateDaysAgo(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Stores the days as daily summary rows (one device, country and source each). */
export async function seedDailyStatistics(days: readonly StatisticsDay[]): Promise<void> {
  await withClient(async (client) => {
    for (const day of days) {
      await client.query(
        `insert into game_daily_statistics (id, stat_date, game_id, device, country, traffic_source,
           page_views, unique_visitors, loaded_visitors, player_loads, launch_attempts, successful_loads)
         values ($1, $2::date, $3, 'DESKTOP', 'UNKNOWN', 'DIRECT', $4, $4, $5, $5, $5, $5)`,
        [uuidV7(), utcDateDaysAgo(day.daysAgo), day.gameId, day.uniqueVisitors, day.loadedVisitors],
      );
    }
  });
}

/** Sets the all-time play counts, as the final daily rollups add them up. */
export async function setPlayCounts(counts: ReadonlyMap<string, number>): Promise<void> {
  await withClient(async (client) => {
    for (const [gameId, plays] of counts) {
      await client.query(`update games set plays_count = $2 where id = $1`, [gameId, plays]);
    }
  });
}

/** Moves the games' publication date back, so the API no longer calls them new. */
export async function publishLongAgo(gameIds: readonly string[], daysAgo: number): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update games set published_at = published_at - make_interval(days => $2)
       where id = any($1::uuid[])`,
      [gameIds, daysAgo],
    );
  });
}

/** Every game's stored scores and badges that are not zero. */
export type RankingsSnapshot = {
  rows: {
    id: string;
    trending_score: number;
    popularity_score: number;
    has_hot_badge: boolean;
    has_top_badge: boolean;
  }[];
};

export async function snapshotRankings(): Promise<RankingsSnapshot> {
  return withClient(async (client) => {
    const result = await client.query<RankingsSnapshot['rows'][number]>(
      `select id, trending_score, popularity_score, has_hot_badge, has_top_badge from games
       where trending_score <> 0 or popularity_score <> 0 or has_hot_badge or has_top_badge`,
    );
    return { rows: result.rows };
  });
}

/** Puts every game's scores and badges back as the snapshot had them (zero for the games it left out). */
export async function restoreRankings(snapshot: RankingsSnapshot): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update games set trending_score = 0, popularity_score = 0, has_hot_badge = false,
         has_top_badge = false
       where not (id = any($1::uuid[]))
         and (trending_score <> 0 or popularity_score <> 0 or has_hot_badge or has_top_badge)`,
      [snapshot.rows.map((row) => row.id)],
    );
    await client.query(
      `update games g set trending_score = s.trending_score, popularity_score = s.popularity_score,
         has_hot_badge = s.has_hot_badge, has_top_badge = s.has_top_badge
       from jsonb_to_recordset($1::jsonb) as s(id uuid, trending_score float8, popularity_score float8,
         has_hot_badge boolean, has_top_badge boolean)
       where g.id = s.id`,
      [JSON.stringify(snapshot.rows)],
    );
  });
}

/**
 * Runs the worker's `compute-trending` once, now, with the repository's .env: it scores the public games
 * from the daily summaries and asks the test API to clear its cached lists.
 */
export async function computeScores(): Promise<void> {
  await run('pnpm', ['run', '--silent', 'run-job', 'compute-trending'], {
    cwd: WORKER_FOLDER,
    timeout: 60_000,
  });
}
