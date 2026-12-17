/**
 * The day partitions of `analytics.analytics_events` (P7-BE-01, decision BE-0032). The SQL functions the
 * migration created do the work; these are their typed calls. Days are UTC calendar dates, `YYYY-MM-DD`.
 */
import { sql, type DatabaseClient, type Transaction } from '@zappyo/database';
import { z } from 'zod';

/** How many days ahead of today partitions exist, so events always have somewhere to go. */
export const PARTITION_DAYS_AHEAD = 7;

const DAY_MS = 86_400_000;

/** The UTC date of a moment. */
export function utcDateOf(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

/** The date `days` after `date` (negative: before). */
export function addDays(date: string, days: number): string {
  return utcDateOf(new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS));
}

/** Creates the partitions of `dayCount` days from `firstDay` that are missing; returns how many it made. */
export async function createEventPartitions(
  database: DatabaseClient | Transaction,
  firstDay: string,
  dayCount: number,
): Promise<number> {
  const [row] = await database.$queryRaw<Array<{ created: number }>>(sql`
    SELECT analytics.create_event_partitions(${firstDay}::date, ${dayCount}::int) AS created`);
  return row?.created ?? 0;
}

const PartitionDaysSchema = z.array(z.object({ day: z.date() }));

/** The day of every partition that exists, oldest first. */
export async function eventPartitionDays(database: DatabaseClient): Promise<string[]> {
  const rows = await database.$queryRaw<unknown[]>(sql`
    SELECT analytics.event_partition_days() AS day`);
  return PartitionDaysSchema.parse(rows).map((row) => utcDateOf(row.day));
}

/** Drops one day's partition with its events; `false` when it did not exist. */
export async function dropEventPartition(database: DatabaseClient, day: string): Promise<boolean> {
  const [row] = await database.$queryRaw<Array<{ dropped: boolean }>>(sql`
    SELECT analytics.drop_event_partition(${day}::date) AS dropped`);
  return row?.dropped ?? false;
}
