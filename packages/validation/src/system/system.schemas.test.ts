import { describe, expect, it } from 'vitest';

import { QUEUE_NAMES } from '../jobs/job-spec.js';
import {
  FailedBuildSchema,
  ListSystemJobsQuerySchema,
  StorageSummarySchema,
  StorageUsageSchema,
  SystemJobSchema,
  SystemQueuesSchema,
} from './system.schemas.js';

const ID = '0190f0f0-0000-7000-8000-00000000000a';
const AT = '2026-12-17T10:00:00.000Z';
const GAME = { id: ID, title: 'Car Racing', slug: 'car-racing' };

const JOB = {
  id: `process-build.${ID}`,
  queue: 'game-processing',
  name: 'process-build',
  state: 'FAILED',
  attemptsMade: 3,
  maxAttempts: 3,
  createdAt: AT,
  processedAt: AT,
  finishedAt: AT,
  failedReason: 'ClamAV did not answer',
  gameId: null,
  buildId: ID,
  submissionId: null,
};

describe('queues and jobs', () => {
  it('count jobs per known queue', () => {
    const queues = QUEUE_NAMES.map((queue) => ({
      queue,
      waiting: 0,
      active: 0,
      delayed: 0,
      failed: 1,
      completed: 5,
      isPaused: false,
    }));
    expect(SystemQueuesSchema.safeParse({ queues, checkedAt: AT }).success).toBe(true);
    expect(
      SystemQueuesSchema.safeParse({ queues: [{ ...queues[0], queue: 'other' }], checkedAt: AT })
        .success,
    ).toBe(false);
  });

  it('list jobs by queue and state, never with their payload', () => {
    expect(ListSystemJobsQuerySchema.parse({ queue: 'email', state: 'FAILED' })).toMatchObject({
      queue: 'email',
      state: 'FAILED',
      page: 1,
    });
    expect(ListSystemJobsQuerySchema.safeParse({ state: 'failed' }).success).toBe(false);
    const parsed = SystemJobSchema.parse({ ...JOB, payload: { link: 'https://secret' }, data: {} });
    expect(parsed).not.toHaveProperty('payload');
    expect(parsed).not.toHaveProperty('data');
    expect(SystemJobSchema.safeParse({ ...JOB, failedReason: 'x'.repeat(1_001) }).success).toBe(
      false,
    );
  });

  it('show a failed build with its game and reason, and only failed or rejected ones', () => {
    const build = {
      id: ID,
      game: GAME,
      versionNumber: 2,
      status: 'REJECTED',
      errorCode: 'MALWARE_FOUND',
      errorMessage: 'A file was flagged by the virus scanner.',
      createdAt: AT,
      updatedAt: AT,
    };
    expect(FailedBuildSchema.safeParse(build).success).toBe(true);
    expect(FailedBuildSchema.safeParse({ ...build, status: 'READY' }).success).toBe(false);
  });
});

describe('storage usage', () => {
  it('says plainly when it was never measured', () => {
    expect(StorageUsageSchema.parse({ status: 'NEVER_MEASURED' })).toEqual({
      status: 'NEVER_MEASURED',
    });
    expect(
      StorageSummarySchema.safeParse({ status: 'NEVER_MEASURED', totalBytes: 0 }).success,
    ).toBe(true);
    expect(StorageUsageSchema.safeParse({ status: 'MEASURED' }).success).toBe(false);
  });

  it('gives buckets, biggest games, the builds retention will clean and temporary files', () => {
    expect(
      StorageUsageSchema.safeParse({
        status: 'MEASURED',
        measuredAt: AT,
        totalBytes: 3_000,
        buckets: [
          { bucket: 'quarantine', bytes: 0, objectCount: 0 },
          { bucket: 'games', bytes: 2_000, objectCount: 20 },
          { bucket: 'media', bytes: 1_000, objectCount: 4 },
        ],
        biggestGames: [{ game: GAME, bytes: 2_000, buildCount: 3 }],
        inactiveBuilds: {
          builds: [{ id: ID, game: GAME, versionNumber: 1, bytes: null, createdAt: AT }],
          count: 1,
          bytes: 0,
        },
        temporaryFiles: { bytes: 0, fileCount: 0 },
      }).success,
    ).toBe(true);
  });
});
