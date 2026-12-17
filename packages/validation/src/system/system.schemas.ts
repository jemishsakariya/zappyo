/**
 * The admin's operational views, `GET /v1/admin/system/…` (P7-BE-08; kyp/backend/api-design.md, system):
 * queues, jobs, failed builds and storage use. All read-only; retrying a failed build is the build's own
 * `POST …/builds/{buildId}/retry`.
 *
 * Jobs never show their payload: a `send-email` payload holds one-time links (invites, password resets,
 * submission status links). A job row has only the fields named here, and the ids of what it works on.
 */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { BuildStatusSchema } from '../common/statuses.js';
import { QUEUE_NAMES } from '../jobs/job-spec.js';

const count = z.number().int().min(0);
const bytes = z.number().int().min(0);

export const QueueNameSchema = z.enum(QUEUE_NAMES);

// ── Queues ────────────────────────────────────────────────────────────────────────────────────────────

/** One queue's job counts, as BullMQ keeps them (completed jobs are kept 24 hours, failed 14 days). */
export const SystemQueueSchema = z.object({
  queue: QueueNameSchema,
  waiting: count,
  active: count,
  delayed: count,
  failed: count,
  completed: count,
  isPaused: z.boolean(),
});

/** `GET /v1/admin/system/queues` (`games.view`): every queue, in `QUEUE_NAMES` order. */
export const SystemQueuesSchema = z.object({
  queues: z.array(SystemQueueSchema),
  checkedAt: z.iso.datetime(),
});

// ── Jobs ──────────────────────────────────────────────────────────────────────────────────────────────

/** The states a job can be listed in. */
export const SYSTEM_JOB_STATES = ['WAITING', 'ACTIVE', 'DELAYED', 'FAILED', 'COMPLETED'] as const;
export const SystemJobStateSchema = z.enum(SYSTEM_JOB_STATES);

/** `GET /v1/admin/system/jobs` (`games.view`): newest first, paged; filter by queue and state. */
export const ListSystemJobsQuerySchema = PaginationQuerySchema.extend({
  queue: QueueNameSchema.optional(),
  state: SystemJobStateSchema.optional(),
});

/** The longest error message a job row shows; the rest is cut. */
export const SYSTEM_JOB_ERROR_MAX_LENGTH = 1_000;

/**
 * One job. Never its payload: only these fields. `gameId`, `buildId` and `submissionId` are the ids the job
 * works on, read by name from the payload when it has them (never for `send-email`). `failedReason` is the
 * last error message, cut to `SYSTEM_JOB_ERROR_MAX_LENGTH`.
 */
export const SystemJobSchema = z.object({
  /** BullMQ's id: our stable id (`process-build.{buildId}`) or a number. */
  id: z.string().max(200),
  queue: QueueNameSchema,
  /** The job name, such as `process-build`. */
  name: z.string().max(100),
  state: SystemJobStateSchema,
  attemptsMade: count,
  maxAttempts: count,
  createdAt: z.iso.datetime(),
  processedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  failedReason: z.string().max(SYSTEM_JOB_ERROR_MAX_LENGTH).nullable(),
  gameId: IdSchema.nullable(),
  buildId: IdSchema.nullable(),
  submissionId: IdSchema.nullable(),
});

// ── Failed builds ─────────────────────────────────────────────────────────────────────────────────────

/** `GET /v1/admin/system/failed-builds` (`games.view`): builds in `FAILED` or `REJECTED`, newest first. */
export const ListFailedBuildsQuerySchema = PaginationQuerySchema;

/** One failed build with its game and its reason (`error_code`, `error_message`). */
export const FailedBuildSchema = z.object({
  id: IdSchema,
  game: z.object({ id: IdSchema, title: z.string(), slug: z.string() }),
  versionNumber: z.number().int().min(1),
  status: BuildStatusSchema.extract(['FAILED', 'REJECTED']),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** When it stopped (its last update). */
  updatedAt: z.iso.datetime(),
});

// ── Storage usage ─────────────────────────────────────────────────────────────────────────────────────

/** The storage buckets (`BUCKETS` in `@zappyo/storage`). */
export const STORAGE_BUCKETS = ['quarantine', 'games', 'media'] as const;
export const StorageBucketSchema = z.enum(STORAGE_BUCKETS);

/** One bucket's size at the last measurement. */
export const StorageBucketUsageSchema = z.object({
  bucket: StorageBucketSchema,
  bytes,
  objectCount: count,
});

/** How many games and inactive builds the storage page lists at most. */
export const STORAGE_USAGE_MAX_ROWS = 50;

/** A game and the space its builds' files take. */
export const StorageGameUsageSchema = z.object({
  game: z.object({ id: IdSchema, title: z.string(), slug: z.string() }),
  bytes,
  buildCount: count,
});

/** A ready build that is not active and that the retention rule will delete on its next run. */
export const StorageInactiveBuildSchema = z.object({
  id: IdSchema,
  game: z.object({ id: IdSchema, title: z.string(), slug: z.string() }),
  versionNumber: z.number().int().min(1),
  /** `null` when the build's size was never recorded. */
  bytes: bytes.nullable(),
  createdAt: z.iso.datetime(),
});

/**
 * The daily `measure-storage-usage` snapshot (decision 0030 section 5). `NEVER_MEASURED` until the job has
 * run once: no number is made up.
 */
export const StorageUsageSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('NEVER_MEASURED') }),
  z.object({
    status: z.literal('MEASURED'),
    measuredAt: z.iso.datetime(),
    totalBytes: bytes,
    buckets: z.array(StorageBucketUsageSchema),
    /** The games whose builds take the most space, biggest first. */
    biggestGames: z.array(StorageGameUsageSchema).max(STORAGE_USAGE_MAX_ROWS),
    /**
     * What the build retention rule (settings group `games`: `keptInactiveBuilds`,
     * `inactiveBuildMinAgeDays`) will clean: the builds (at most `STORAGE_USAGE_MAX_ROWS`), how many in all,
     * and the space they free. Active builds are never in it.
     */
    inactiveBuilds: z.object({
      builds: z.array(StorageInactiveBuildSchema).max(STORAGE_USAGE_MAX_ROWS),
      count,
      bytes,
    }),
    /** The worker's temporary folder on the machine that measured (each worker has its own). */
    temporaryFiles: z.object({ bytes, fileCount: count }),
  }),
]);

/** `GET /v1/admin/system/storage-usage` (`settings.manage`). */
export const SystemStorageUsageSchema = StorageUsageSchema;

/** The dashboard's short form of the last measurement. */
export const StorageSummarySchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('NEVER_MEASURED') }),
  z.object({
    status: z.literal('MEASURED'),
    measuredAt: z.iso.datetime(),
    /** The date the snapshot belongs to. */
    date: CalendarDateSchema,
    totalBytes: bytes,
    buckets: z.array(StorageBucketUsageSchema),
  }),
]);

export type SystemQueue = z.infer<typeof SystemQueueSchema>;
export type SystemQueues = z.infer<typeof SystemQueuesSchema>;
export type SystemJobState = z.infer<typeof SystemJobStateSchema>;
export type ListSystemJobsQuery = z.infer<typeof ListSystemJobsQuerySchema>;
export type SystemJob = z.infer<typeof SystemJobSchema>;
export type ListFailedBuildsQuery = z.infer<typeof ListFailedBuildsQuerySchema>;
export type FailedBuild = z.infer<typeof FailedBuildSchema>;
export type StorageBucket = z.infer<typeof StorageBucketSchema>;
export type StorageBucketUsage = z.infer<typeof StorageBucketUsageSchema>;
export type StorageGameUsage = z.infer<typeof StorageGameUsageSchema>;
export type StorageInactiveBuild = z.infer<typeof StorageInactiveBuildSchema>;
export type StorageUsage = z.infer<typeof StorageUsageSchema>;
export type StorageSummary = z.infer<typeof StorageSummarySchema>;
