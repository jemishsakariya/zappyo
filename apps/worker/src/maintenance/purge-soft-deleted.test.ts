import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import type { PurgedBinnedGames } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { purgeSoftDeletedJob } from './purge-soft-deleted.job.js';

/** Prisma connects on the first query only; this job never queries: the API deletes. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const DELETED_ID = '0190f0f0-0000-7000-8000-000000000001';
const SKIPPED_ID = '0190f0f0-0000-7000-8000-000000000002';

function run(purgeBinnedGames: () => Promise<PurgedBinnedGames>) {
  const captured = captureLogger();
  const outcome = purgeSoftDeletedJob.run(
    {
      id: '1',
      name: 'purge-soft-deleted',
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    {
      logger: captured.logger,
      database: UNUSED_DATABASE,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: { ...unusedInternalApi(), purgeBinnedGames },
      website: null,
      now: () => new Date(),
    },
    new AbortController().signal,
  );
  return { outcome, lines: captured.lines };
}

describe('purge-soft-deleted (P7-BE-12)', () => {
  it('asks the API to delete the games past the bin retention, and logs what it did', async () => {
    let calls = 0;
    const { outcome, lines } = run(() => {
      calls += 1;
      return Promise.resolve({ deleted: [DELETED_ID], skipped: [SKIPPED_ID] });
    });
    await outcome;
    expect(calls).toBe(1);
    expect(
      lines.find((line) => line.msg === 'games past the bin retention deleted forever'),
    ).toMatchObject({ deleted: 1, skipped: 1, skippedGameIds: [SKIPPED_ID] });
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { outcome } = run(() => Promise.reject(new Error('API down')));
    await expect(outcome).rejects.toThrow('API down');
  });
});
