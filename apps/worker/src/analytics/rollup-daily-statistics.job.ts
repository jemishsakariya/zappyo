/**
 * `rollup-daily-statistics` and `finalise-daily-statistics` (P7-BE-05, kyp/backend/analytics.md section 6),
 * on the `analytics` queue.
 *
 * - `rollup-daily-statistics` rebuilds one day's summaries (today, UTC, when the payload names none). Hourly
 *   at :05; safe to rerun, and it never adds plays.
 * - `finalise-daily-statistics` is the final run: for the day named, or else for every day before today not
 *   final yet (oldest first, so a worker that was down catches up), it rebuilds the day and adds its
 *   successful loads to `games.plays_count` exactly once. Daily at 00:20 UTC. A day is final only once it has
 *   ended. Afterwards it asks the API to refresh the cached lists, which show play counts.
 */
import { FINALISE_DAILY_STATISTICS, ROLLUP_DAILY_STATISTICS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { daysToFinalise, rollUpDay } from './daily-rollup.js';
import { utcDateOf } from './event-partitions.js';

/** The most days one final run catches up on. */
export const FINALISE_MAX_DAYS_PER_RUN = 31;

export const rollupDailyStatisticsJob = defineJob(
  ROLLUP_DAILY_STATISTICS,
  async ({ date }, { database, now, logger }) => {
    const result = await rollUpDay(database, date ?? utcDateOf(now()), {
      isFinal: false,
      now: now(),
    });
    logger.info(result, 'daily statistics rebuilt');
  },
);

export const finaliseDailyStatisticsJob = defineJob(
  FINALISE_DAILY_STATISTICS,
  async ({ date }, { database, internalApi, now, logger, signal }) => {
    const today = utcDateOf(now());
    if (date !== undefined && date >= today) {
      logger.warn({ date, today }, 'a day is finalised only once it has ended; nothing done');
      return;
    }
    const days =
      date === undefined
        ? await daysToFinalise(database, today, FINALISE_MAX_DAYS_PER_RUN)
        : [date];
    for (const day of days) {
      if (signal.aborted) {
        break;
      }
      const result = await rollUpDay(database, day, { isFinal: true, now: now() });
      logger.info(result, 'daily statistics finalised');
    }
    await internalApi.refreshGameRankings(signal);
  },
);
