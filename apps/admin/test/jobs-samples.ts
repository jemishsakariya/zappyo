import {
  FailedBuildSchema,
  QUEUE_NAMES,
  SystemJobSchema,
  SystemQueuesSchema,
  SystemStorageUsageSchema,
  type FailedBuild,
  type StorageUsage,
  type SystemJob,
  type SystemQueues,
} from '@zappyo/validation';

/* Queues, jobs, failed builds and storage use for the System screens' tests (P7-AD-09, P7-AD-10). */

export const JOB_GAME_ID = '0190b5a4-0000-7000-8000-00000000d001';
export const JOB_BUILD_ID = '0190b5a4-0000-7000-8000-00000000d002';
export const SECOND_GAME_ID = '0190b5a4-0000-7000-8000-00000000d003';

/** Every queue, with a few failed jobs in game processing. */
export function sampleQueues(): SystemQueues {
  return SystemQueuesSchema.parse({
    queues: QUEUE_NAMES.map((queue) => ({
      queue,
      waiting: queue === 'email' ? 4 : 0,
      active: queue === 'game-processing' ? 1 : 0,
      delayed: 0,
      failed: queue === 'game-processing' ? 2 : 0,
      completed: 12,
      isPaused: queue === 'analytics',
    })),
    checkedAt: '2026-12-16T11:59:00.000Z',
  });
}

export function sampleJob(overrides: Partial<SystemJob> = {}): SystemJob {
  return SystemJobSchema.parse({
    id: `process-build.${JOB_BUILD_ID}`,
    queue: 'game-processing',
    name: 'process-build',
    state: 'FAILED',
    attemptsMade: 3,
    maxAttempts: 3,
    createdAt: '2026-12-16T10:00:00.000Z',
    processedAt: '2026-12-16T10:00:05.000Z',
    finishedAt: '2026-12-16T10:02:00.000Z',
    failedReason: 'The scanner did not answer in time.',
    gameId: JOB_GAME_ID,
    buildId: JOB_BUILD_ID,
    submissionId: null,
    ...overrides,
  });
}

/** A `send-email` job: the API never sends its payload (one-time links). */
export function sampleEmailJob(): SystemJob {
  return sampleJob({
    id: '42',
    queue: 'email',
    name: 'send-email',
    state: 'COMPLETED',
    attemptsMade: 1,
    failedReason: null,
    gameId: null,
    buildId: null,
  });
}

export function sampleFailedBuild(overrides: Partial<FailedBuild> = {}): FailedBuild {
  return FailedBuildSchema.parse({
    id: JOB_BUILD_ID,
    game: { id: JOB_GAME_ID, title: 'Car Racing', slug: 'car-racing' },
    versionNumber: 3,
    status: 'FAILED',
    errorCode: 'SCAN_UNAVAILABLE',
    errorMessage: 'ClamAV did not answer.',
    createdAt: '2026-12-16T09:58:00.000Z',
    updatedAt: '2026-12-16T10:02:00.000Z',
    ...overrides,
  });
}

/** A measured snapshot with one inactive build to clean. */
export function sampleStorageUsage(): StorageUsage {
  return SystemStorageUsageSchema.parse({
    status: 'MEASURED',
    measuredAt: '2026-12-16T03:10:00.000Z',
    totalBytes: 3 * 1024 ** 3,
    buckets: [
      { bucket: 'quarantine', bytes: 5 * 1024 ** 2, objectCount: 2 },
      { bucket: 'games', bytes: 2 * 1024 ** 3, objectCount: 1_200 },
      { bucket: 'media', bytes: 1024 ** 3 - 5 * 1024 ** 2, objectCount: 800 },
    ],
    biggestGames: [
      {
        game: { id: JOB_GAME_ID, title: 'Car Racing', slug: 'car-racing' },
        bytes: 1536 * 1024 ** 2,
        buildCount: 4,
      },
      {
        game: { id: SECOND_GAME_ID, title: 'Puzzle Land', slug: 'puzzle-land' },
        bytes: 512 * 1024 ** 2,
        buildCount: 1,
      },
    ],
    inactiveBuilds: {
      builds: [
        {
          id: '0190b5a4-0000-7000-8000-00000000d004',
          game: { id: JOB_GAME_ID, title: 'Car Racing', slug: 'car-racing' },
          versionNumber: 1,
          bytes: 300 * 1024 ** 2,
          createdAt: '2026-10-01T09:00:00.000Z',
        },
      ],
      count: 1,
      bytes: 300 * 1024 ** 2,
    },
    temporaryFiles: { bytes: 2048, fileCount: 3 },
  });
}
