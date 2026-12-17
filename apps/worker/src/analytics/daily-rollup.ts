/**
 * The daily rollup (P7-BE-05, kyp/backend/analytics.md section 6): rebuilds one UTC day's summary rows from
 * its raw events, in one transaction that deletes the day's rows and inserts them again, so a run can be
 * repeated at any time. Suspected bots are left out of every summary.
 *
 * Rules:
 * - A country with fewer than `MIN_COUNTRY_EVENTS` events on the day is summed as `OTHER`.
 * - A visitor's successful loads of one game count up to `MAX_LOADS_PER_VISITOR_PER_GAME` a day (section 5:
 *   one visitor's share of a game's plays is capped); events without a visitor (no tab id) are not capped.
 * - A like is a vote set to like from anything else; a dislike likewise. Taking a vote back counts nothing.
 * - Only games and categories that still exist get rows (an event may name one deleted since).
 *
 * The final run of a day (`finaliseDay`) also adds the day's successful loads to `games.plays_count`, once:
 * `analytics_rollup_days.finalized_at` marks it, and a later run of either kind never adds them again.
 */
import { runInTransaction, sql, type DatabaseClient, type Transaction } from '@zappyo/database';

import { addDays } from './event-partitions.js';

export const MIN_COUNTRY_EVENTS = 20;
export const MAX_LOADS_PER_VISITOR_PER_GAME = 10;

/** A rollup of a big day reads every event of it; it may take a while. */
const ROLLUP_TRANSACTION_TIMEOUT_MS = 10 * 60_000;

export interface RollupResult {
  date: string;
  /** Raw events of the day, suspected bots included. */
  eventsRead: number;
  /** `true` when this run added the day's plays to `games.plays_count`. */
  finalized: boolean;
  /** Plays this run added. */
  playsAdded: number;
}

/** Copies the day's events, bots left out and small countries as `OTHER`, into a temporary table. */
async function collectDayEvents(transaction: Transaction, date: string): Promise<void> {
  await transaction.$executeRaw(sql`
    CREATE TEMPORARY TABLE rollup_events ON COMMIT DROP AS
    WITH day_events AS (
      SELECT * FROM analytics.analytics_events
      WHERE occurred_at >= ${date}::date AT TIME ZONE 'UTC'
        AND occurred_at < (${addDays(date, 1)}::date) AT TIME ZONE 'UTC'
        AND NOT is_suspected_bot
    ),
    country_sizes AS (SELECT country, count(*) AS events FROM day_events GROUP BY country)
    SELECT e.event_name, e.visitor_hash, e.game_id, e.category_id, e.properties,
      e.device::analytics_device AS device,
      e.traffic_source::traffic_source AS traffic_source,
      CASE WHEN e.country <> 'UNKNOWN' AND c.events < ${MIN_COUNTRY_EVENTS} THEN 'OTHER'
        ELSE e.country END AS country
    FROM day_events e JOIN country_sizes c ON c.country = e.country`);
}

async function rebuildGameRows(transaction: Transaction, date: string): Promise<void> {
  await transaction.$executeRaw(sql`
    INSERT INTO game_daily_statistics (id, stat_date, game_id, device, country, traffic_source,
      page_views, unique_visitors, loaded_visitors, player_loads, launch_attempts,
      successful_loads, successful_loads_sdk_ready, failed_loads, failed_loads_timeout,
      failed_loads_frame_failed, failed_loads_game_error, load_time_ms_sum, load_time_count, sessions,
      session_seconds_sum, game_starts, game_overs, favorites_added, favorites_removed, likes, dislikes,
      reports)
    WITH per_visitor_loads AS (
      SELECT game_id, device, country, traffic_source, visitor_hash,
        count(*) AS loads,
        count(*) FILTER (WHERE properties->>'signal' = 'SDK_READY') AS sdk_ready_loads
      FROM rollup_events
      WHERE event_name = 'game_load_success' AND game_id IS NOT NULL
      GROUP BY game_id, device, country, traffic_source, visitor_hash
    ),
    loads AS (
      SELECT game_id, device, country, traffic_source,
        sum(CASE WHEN visitor_hash IS NULL THEN loads
          ELSE LEAST(loads, ${MAX_LOADS_PER_VISITOR_PER_GAME}) END) AS successful_loads,
        sum(CASE WHEN visitor_hash IS NULL THEN sdk_ready_loads
          ELSE LEAST(sdk_ready_loads, ${MAX_LOADS_PER_VISITOR_PER_GAME}) END) AS sdk_ready_loads
      FROM per_visitor_loads
      GROUP BY game_id, device, country, traffic_source
    ),
    counts AS (
      SELECT game_id, device, country, traffic_source,
        count(*) FILTER (WHERE event_name = 'page_view') AS page_views,
        count(DISTINCT visitor_hash) AS unique_visitors,
        count(DISTINCT visitor_hash) FILTER (WHERE event_name = 'game_load_success')
          AS loaded_visitors,
        count(*) FILTER (WHERE event_name = 'game_player_load') AS player_loads,
        count(*) FILTER (WHERE event_name = 'game_launch_attempt') AS launch_attempts,
        count(*) FILTER (WHERE event_name = 'game_load_failure') AS failed_loads,
        count(*) FILTER (WHERE event_name = 'game_load_failure' AND properties->>'reason' = 'TIMEOUT')
          AS failed_loads_timeout,
        count(*) FILTER (
          WHERE event_name = 'game_load_failure' AND properties->>'reason' = 'FRAME_FAILED'
        ) AS failed_loads_frame_failed,
        count(*) FILTER (
          WHERE event_name = 'game_load_failure' AND properties->>'reason' = 'GAME_ERROR'
        ) AS failed_loads_game_error,
        COALESCE(sum((properties->>'loadMs')::bigint)
          FILTER (WHERE event_name = 'game_load_success'), 0) AS load_time_ms_sum,
        count(*) FILTER (WHERE event_name = 'game_load_success') AS load_time_count,
        count(*) FILTER (WHERE event_name = 'game_session_end') AS sessions,
        COALESCE(sum((properties->>'durationSeconds')::bigint)
          FILTER (WHERE event_name = 'game_session_end'), 0) AS session_seconds_sum,
        count(*) FILTER (WHERE event_name = 'game_started') AS game_starts,
        count(*) FILTER (WHERE event_name = 'game_over') AS game_overs,
        count(*) FILTER (WHERE event_name = 'favorite_added') AS favorites_added,
        count(*) FILTER (WHERE event_name = 'favorite_removed') AS favorites_removed,
        count(*) FILTER (WHERE event_name = 'rating_set' AND properties->>'value' = '1'
          AND properties->>'previousValue' IS DISTINCT FROM '1') AS likes,
        count(*) FILTER (WHERE event_name = 'rating_set' AND properties->>'value' = '-1'
          AND properties->>'previousValue' IS DISTINCT FROM '-1') AS dislikes,
        count(*) FILTER (WHERE event_name = 'game_report_submitted') AS reports
      FROM rollup_events
      WHERE game_id IS NOT NULL
      GROUP BY game_id, device, country, traffic_source
    )
    SELECT uuidv7(), ${date}::date, c.game_id, c.device, c.country, c.traffic_source,
      c.page_views, c.unique_visitors, c.loaded_visitors, c.player_loads, c.launch_attempts,
      COALESCE(l.successful_loads, 0), COALESCE(l.sdk_ready_loads, 0), c.failed_loads,
      c.failed_loads_timeout, c.failed_loads_frame_failed, c.failed_loads_game_error,
      c.load_time_ms_sum, c.load_time_count, c.sessions, c.session_seconds_sum, c.game_starts,
      c.game_overs, c.favorites_added, c.favorites_removed, c.likes, c.dislikes, c.reports
    FROM counts c
      JOIN games g ON g.id = c.game_id
      LEFT JOIN loads l ON l.game_id = c.game_id AND l.device = c.device AND l.country = c.country
        AND l.traffic_source = c.traffic_source`);
}

async function rebuildSiteRows(transaction: Transaction, date: string): Promise<void> {
  await transaction.$executeRaw(sql`
    INSERT INTO site_daily_statistics (id, stat_date, device, country, traffic_source, page_views,
      unique_visitors, searches, zero_result_searches, game_launches)
    SELECT uuidv7(), ${date}::date, device, country, traffic_source,
      count(*) FILTER (WHERE event_name = 'page_view'),
      count(DISTINCT visitor_hash),
      count(*) FILTER (WHERE event_name = 'search_performed'),
      count(*) FILTER (WHERE event_name = 'search_performed' AND properties->>'resultCount' = '0'),
      count(*) FILTER (WHERE event_name = 'game_launch_attempt')
    FROM rollup_events
    GROUP BY device, country, traffic_source`);
}

async function rebuildCategoryRows(transaction: Transaction, date: string): Promise<void> {
  await transaction.$executeRaw(sql`
    INSERT INTO category_daily_statistics (id, stat_date, category_id, device, country, traffic_source,
      category_views, unique_visitors)
    SELECT uuidv7(), ${date}::date, e.category_id, e.device, e.country, e.traffic_source,
      count(*), count(DISTINCT e.visitor_hash)
    FROM rollup_events e JOIN categories c ON c.id = e.category_id
    WHERE e.event_name = 'category_view'
    GROUP BY e.category_id, e.device, e.country, e.traffic_source`);
}

async function rebuildSearchRows(transaction: Transaction, date: string): Promise<void> {
  await transaction.$executeRaw(sql`
    INSERT INTO search_query_daily_statistics (id, stat_date, normalized_query, searches,
      zero_result_searches)
    SELECT uuidv7(), ${date}::date, properties->>'query', count(*),
      count(*) FILTER (WHERE properties->>'resultCount' = '0')
    FROM rollup_events
    WHERE event_name = 'search_performed'
      AND length(properties->>'query') BETWEEN 1 AND 100
    GROUP BY properties->>'query'`);
}

/** Deletes the day's summary rows and builds them again from its events; returns the events read. */
async function rebuildDay(transaction: Transaction, date: string): Promise<number> {
  for (const table of [
    sql`game_daily_statistics`,
    sql`site_daily_statistics`,
    sql`category_daily_statistics`,
    sql`search_query_daily_statistics`,
  ]) {
    await transaction.$executeRaw(sql`DELETE FROM ${table} WHERE stat_date = ${date}::date`);
  }
  await collectDayEvents(transaction, date);
  await rebuildGameRows(transaction, date);
  await rebuildSiteRows(transaction, date);
  await rebuildCategoryRows(transaction, date);
  await rebuildSearchRows(transaction, date);
  const [counted] = await transaction.$queryRaw<Array<{ events: bigint }>>(sql`
    SELECT count(*) AS events FROM analytics.analytics_events
    WHERE occurred_at >= ${date}::date AT TIME ZONE 'UTC'
      AND occurred_at < (${addDays(date, 1)}::date) AT TIME ZONE 'UTC'`);
  return Number(counted?.events ?? 0);
}

/**
 * Rebuilds one day and, when `isFinal` and the day was never finalised, adds its plays to `games.plays_count`
 * and marks it final. The day's marker row is locked first, so two runs of one day wait for each other.
 */
export async function rollUpDay(
  database: DatabaseClient,
  date: string,
  { isFinal, now }: { isFinal: boolean; now: Date },
): Promise<RollupResult> {
  return runInTransaction(
    database,
    async (transaction) => {
      await transaction.$executeRaw(sql`
        INSERT INTO analytics_rollup_days (stat_date, rolled_up_at, updated_at)
        VALUES (${date}::date, ${now}, ${now})
        ON CONFLICT (stat_date) DO NOTHING`);
      const [marker] = await transaction.$queryRaw<Array<{ finalized_at: Date | null }>>(sql`
        SELECT finalized_at FROM analytics_rollup_days WHERE stat_date = ${date}::date FOR UPDATE`);
      const wasFinal = marker?.finalized_at !== null && marker?.finalized_at !== undefined;
      if (isFinal && wasFinal) {
        // Final already: the plays are counted and the summaries were built by that run.
        return { date, eventsRead: 0, finalized: false, playsAdded: 0 };
      }
      const eventsRead = await rebuildDay(transaction, date);
      let playsAdded = 0;
      if (isFinal) {
        await transaction.$executeRaw(sql`
          UPDATE games g SET plays_count = g.plays_count + day.loads
          FROM (
            SELECT game_id, sum(successful_loads) AS loads FROM game_daily_statistics
            WHERE stat_date = ${date}::date GROUP BY game_id HAVING sum(successful_loads) > 0
          ) AS day
          WHERE g.id = day.game_id`);
        const [added] = await transaction.$queryRaw<Array<{ loads: bigint | null }>>(sql`
          SELECT sum(successful_loads) AS loads FROM game_daily_statistics
          WHERE stat_date = ${date}::date`);
        playsAdded = Number(added?.loads ?? 0);
      }
      await transaction.$executeRaw(sql`
        UPDATE analytics_rollup_days
        SET rolled_up_at = ${now}, events_read = ${eventsRead}, updated_at = ${now}
          ${isFinal ? sql`, finalized_at = ${now}` : sql``}
        WHERE stat_date = ${date}::date`);
      return { date, eventsRead, finalized: isFinal, playsAdded };
    },
    { timeoutMs: ROLLUP_TRANSACTION_TIMEOUT_MS },
  );
}

/** The days before `today` with a raw partition or a rollup row that are not final yet, oldest first. */
export async function daysToFinalise(
  database: DatabaseClient,
  today: string,
  limit: number,
): Promise<string[]> {
  const rows = await database.$queryRaw<Array<{ day: Date }>>(sql`
    SELECT day FROM (
      SELECT analytics.event_partition_days() AS day
      UNION SELECT stat_date FROM analytics_rollup_days
    ) AS days
    WHERE day < ${today}::date
      AND NOT EXISTS (
        SELECT 1 FROM analytics_rollup_days r WHERE r.stat_date = days.day AND r.finalized_at IS NOT NULL
      )
    ORDER BY day
    LIMIT ${limit}`);
  return rows.map((row) => row.day.toISOString().slice(0, 10));
}
