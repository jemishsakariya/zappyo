/**
 * Jobs of the `analytics` queue (kyp/backend/jobs-and-worker.md section 4, kyp/backend/analytics.md). The
 * queue runs one job at a time, so a flush, a rollup and the score computation never overlap.
 */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { defineJobSpec } from './job-spec.js';

const MINUTE_MS = 60_000;

/**
 * Moves buffered events from the Redis list into `analytics_events` in bulk (P7-BE-04). Every minute; a
 * batch that cannot be stored goes back to the list.
 */
export const FLUSH_EVENT_BUFFER = defineJobSpec({
  name: 'flush-event-buffer',
  queue: 'analytics',
  payload: z.strictObject({}),
  attempts: 3,
  backoff: { type: 'fixed', delayMs: 10_000 },
  timeoutMs: 5 * MINUTE_MS,
});

/**
 * The day a rollup rebuilds. Left out by the schedules: `rollup-daily-statistics` then takes today (UTC)
 * and `finalise-daily-statistics` every day before today not finalised yet, so a fixed repeatable payload
 * never names a stale date.
 */
const RollupPayloadSchema = z.strictObject({ date: CalendarDateSchema.optional() });

/**
 * Rebuilds the daily summary rows of one day from its raw events, in one transaction, leaving out suspected
 * bots (P7-BE-05). Hourly for today so far; safe to rerun.
 */
export const ROLLUP_DAILY_STATISTICS = defineJobSpec({
  name: 'rollup-daily-statistics',
  queue: 'analytics',
  payload: RollupPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 15 * MINUTE_MS,
});

/**
 * The final rollup of a finished day: rebuilds it, then adds its plays to `games.plays_count` exactly once
 * (the day's `analytics_rollup_days.finalized_at`). Daily shortly after midnight UTC, for yesterday and any
 * earlier day a stopped worker missed.
 */
export const FINALISE_DAILY_STATISTICS = defineJobSpec({
  name: 'finalise-daily-statistics',
  queue: 'analytics',
  payload: RollupPayloadSchema,
  attempts: 5,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 30 * MINUTE_MS,
});

/**
 * Recalculates `popularity_score`, `trending_score` and the `HOT` and `TOP` badges of published games from
 * the daily summaries (P7-BE-06, analytics.md section 8), then asks the API to refresh the lists.
 */
export const COMPUTE_TRENDING = defineJobSpec({
  name: 'compute-trending',
  queue: 'analytics',
  payload: z.strictObject({}),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 10 * MINUTE_MS,
});

/**
 * Keeps the raw event partitions in shape (P7-BE-01, P7-BE-12): creates the next days' partitions, and
 * drops the days older than `analytics.rawEventRetentionDays` whose rollup is final. Daily.
 */
export const PURGE_OLD_ANALYTICS_EVENTS = defineJobSpec({
  name: 'purge-old-analytics-events',
  queue: 'analytics',
  payload: z.strictObject({}),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 10 * MINUTE_MS,
});
