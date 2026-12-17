/**
 * The admin's System screens (P7-BE-08; kyp/backend/api-design.md, system): queue counts, jobs, failed
 * builds and the storage usage snapshot. Read-only.
 *
 * - A job row shows named fields only, never the payload; its error text loses addresses and links
 *   (`job-error-text.ts`). The ids a job works on are shown only when they are ids, and never for
 *   `send-email`.
 * - Storage usage is what the worker's daily `measure-storage-usage` saved: the API holds no listing of its
 *   own and never shows a storage key. Before the first run it answers `NEVER_MEASURED`.
 */
import {
  IdSchema,
  StorageSummarySchema,
  StorageUsageSchema,
  type FailedBuild,
  type ListFailedBuildsQuery,
  type ListSystemJobsQuery,
  type StorageSummary,
  type StorageUsage,
  type SystemJob,
  type SystemQueues,
} from '@zappyo/validation';

import { paginate, type Page } from '../../common/http/paginate.js';
import type { InspectedJob, QueueInspector } from '../../common/queues/queue-inspector.js';
import type { Clock } from '../../common/time/clock.js';
import { safeJobErrorText } from './job-error-text.js';
import type { FailedBuildRow, StorageSnapshotRow, SystemRepository } from './system.repository.js';

/** Jobs whose payload is never read, not even for ids: they carry one-time links. */
const PRIVATE_PAYLOAD_JOBS: ReadonlySet<string> = new Set(['send-email']);

export interface SystemService {
  queues(): Promise<SystemQueues>;
  listJobs(query: ListSystemJobsQuery): Promise<Page<SystemJob>>;
  listFailedBuilds(query: ListFailedBuildsQuery): Promise<Page<FailedBuild>>;
  storageUsage(): Promise<StorageUsage>;
  /** The dashboard's short form of the same snapshot (P7-BE-08): its day, total and buckets. */
  storageSummary(): Promise<StorageSummary>;
}

function idOrNull(value: unknown): string | null {
  const parsed = IdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A job row: named fields only (`SystemJobSchema`). */
export function toSystemJob(job: InspectedJob): SystemJob {
  const ids = PRIVATE_PAYLOAD_JOBS.has(job.name)
    ? { gameId: null, buildId: null, submissionId: null }
    : job.payloadIds;
  return {
    id: job.id,
    queue: job.queue,
    name: job.name,
    state: job.state,
    attemptsMade: job.attemptsMade,
    maxAttempts: job.maxAttempts,
    createdAt: job.createdAt.toISOString(),
    processedAt: job.processedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    failedReason: safeJobErrorText(job.failedReason),
    gameId: idOrNull(ids.gameId),
    buildId: idOrNull(ids.buildId),
    submissionId: idOrNull(ids.submissionId),
  };
}

function toFailedBuild(row: FailedBuildRow): FailedBuild {
  return {
    id: row.id,
    game: row.game,
    versionNumber: row.versionNumber,
    // The repository reads only these two statuses.
    status: row.status === 'REJECTED' ? 'REJECTED' : 'FAILED',
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The snapshot's day, total and buckets, checked by the same schema as the full usage. */
function toStorageSummary(row: StorageSnapshotRow): StorageSummary {
  return StorageSummarySchema.parse({
    status: 'MEASURED',
    measuredAt: row.measuredAt.toISOString(),
    date: row.date.toISOString().slice(0, 10),
    totalBytes: Number(row.totalBytes),
    buckets: row.buckets,
  });
}

/** The snapshot as the contract shows it; its JSON columns are checked by the same schema. */
function toStorageUsage(row: StorageSnapshotRow): StorageUsage {
  return StorageUsageSchema.parse({
    status: 'MEASURED',
    measuredAt: row.measuredAt.toISOString(),
    totalBytes: Number(row.totalBytes),
    buckets: row.buckets,
    biggestGames: row.biggestGames,
    inactiveBuilds: row.inactiveBuilds,
    temporaryFiles: {
      bytes: Number(row.temporaryBytes),
      fileCount: row.temporaryFileCount,
    },
  });
}

export function createSystemService({
  repository,
  queues,
  clock,
}: {
  repository: SystemRepository;
  queues: Pick<QueueInspector, 'counts' | 'listJobs'>;
  clock: Clock;
}): SystemService {
  return {
    async queues() {
      return { queues: await queues.counts(), checkedAt: clock.now().toISOString() };
    },

    async listJobs(query) {
      return paginate(query, async (window) => {
        const { items, total } = await queues.listJobs(
          { queue: query.queue, state: query.state },
          window,
        );
        return { items: items.map(toSystemJob), total };
      });
    },

    async listFailedBuilds(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.listFailedBuilds(window);
        return { items: items.map(toFailedBuild), total };
      });
    },

    async storageUsage() {
      const row = await repository.findLatestSnapshot();
      return row === null ? { status: 'NEVER_MEASURED' } : toStorageUsage(row);
    },

    async storageSummary() {
      const row = await repository.findLatestSnapshot();
      return row === null ? { status: 'NEVER_MEASURED' } : toStorageSummary(row);
    },
  };
}
