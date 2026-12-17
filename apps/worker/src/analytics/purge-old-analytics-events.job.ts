/**
 * `purge-old-analytics-events` (P7-BE-01 and P7-BE-12, kyp/backend/database-design.md section 14): daily at
 * 04:30 UTC on the `analytics` queue.
 *
 * 1. Creates the day partitions from today to `PARTITION_DAYS_AHEAD` days ahead that are missing.
 * 2. Drops the partitions of the days older than `analytics.rawEventRetentionDays`, but never one whose
 *    rollup is not final: its events would be lost before they were counted.
 *
 * Running it twice changes nothing more.
 */
import { PURGE_OLD_ANALYTICS_EVENTS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { readSettings } from '../common/settings.js';
import {
  addDays,
  createEventPartitions,
  dropEventPartition,
  eventPartitionDays,
  PARTITION_DAYS_AHEAD,
  utcDateOf,
} from './event-partitions.js';

export const purgeOldAnalyticsEventsJob = defineJob(
  PURGE_OLD_ANALYTICS_EVENTS,
  async (_payload, { database, now, logger, signal }) => {
    const today = utcDateOf(now());
    const created = await createEventPartitions(database, today, PARTITION_DAYS_AHEAD + 1);

    const { rawEventRetentionDays } = await readSettings(database, 'analytics');
    const oldestKept = addDays(today, -rawEventRetentionDays);
    const oldDays = (await eventPartitionDays(database)).filter((day) => day < oldestKept);
    const finalDays = new Set(
      (
        await database.analyticsRollupDay.findMany({
          where: {
            statDate: { in: oldDays.map((day) => new Date(`${day}T00:00:00.000Z`)) },
            finalizedAt: { not: null },
          },
          select: { statDate: true },
        })
      ).map((row) => utcDateOf(row.statDate)),
    );
    const dropped: string[] = [];
    const kept: string[] = [];
    for (const day of oldDays) {
      if (signal.aborted) {
        break;
      }
      if (finalDays.has(day)) {
        if (await dropEventPartition(database, day)) {
          dropped.push(day);
        }
      } else {
        kept.push(day);
      }
    }
    if (kept.length > 0) {
      logger.warn({ days: kept }, 'old analytics partitions kept: their rollup is not final');
    }
    logger.info({ created, dropped }, 'analytics partitions maintained');
  },
);
