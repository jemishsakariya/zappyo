/**
 * `measure-storage-usage` (kyp/backend/jobs-and-worker.md, maintenance queue), daily at 04:15 UTC, after the
 * build retention purge. Measures each bucket, the biggest games, the inactive builds the retention rule will
 * clean and this worker's temporary folder, and saves one snapshot per UTC day in
 * `storage_usage_snapshots` (decision 0030 section 5). A second run on the same day replaces that day's
 * snapshot, so running it twice is harmless. Snapshots older than a year are deleted.
 *
 * Only the worker holds storage keys to list buckets; the API reads the snapshot and never lists storage.
 */
import { BUCKETS } from '@zappyo/storage';
import { MEASURE_STORAGE_USAGE, type StorageBucketUsage } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { readSettings } from '../common/settings.js';
import {
  findBiggestGames,
  findInactiveBuilds,
  measureBucket,
  measureFolder,
} from './storage-usage.js';

/** How long daily snapshots are kept. */
export const STORAGE_SNAPSHOT_RETENTION_DAYS = 366;
const DAY_MS = 86_400_000;

/** The UTC day a time belongs to, as a date at midnight UTC (the `date` column). */
export function utcDayOf(time: Date): Date {
  return new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate()));
}

export const measureStorageUsageJob = defineJob(
  MEASURE_STORAGE_USAGE,
  async (_payload, { database, storage, tempDir, now, logger, signal }) => {
    const measuredAt = now();
    const buckets: StorageBucketUsage[] = [];
    for (const bucket of BUCKETS) {
      buckets.push(await measureBucket(storage, bucket, signal));
    }
    const games = await readSettings(database, 'games');
    const biggestGames = await findBiggestGames(database);
    const inactiveBuilds = await findInactiveBuilds(database, games, measuredAt);
    const temporary = await measureFolder(tempDir, signal);
    const totalBytes = buckets.reduce((sum, bucket) => sum + bucket.bytes, 0);

    const values = {
      measuredAt,
      totalBytes: BigInt(totalBytes),
      buckets,
      biggestGames,
      inactiveBuilds,
      temporaryBytes: BigInt(temporary.bytes),
      temporaryFileCount: temporary.fileCount,
    };
    const date = utcDayOf(measuredAt);
    await database.storageUsageSnapshot.upsert({
      where: { date },
      create: { date, ...values },
      update: values,
    });
    const { count: removed } = await database.storageUsageSnapshot.deleteMany({
      where: {
        date: { lt: new Date(date.getTime() - STORAGE_SNAPSHOT_RETENTION_DAYS * DAY_MS) },
      },
    });
    logger.info(
      { totalBytes, inactiveBuilds: inactiveBuilds.count, removedSnapshots: removed },
      'storage usage measured',
    );
  },
);
