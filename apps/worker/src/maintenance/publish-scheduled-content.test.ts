import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import type { ScheduledPublishResult } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import type { InternalApi } from '#src/common/internal-api.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { publishScheduledContentJob } from './publish-scheduled-content.job.js';

/** Prisma connects on the first query only; this job never queries. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const GAME_ID = '0190f0f0-0000-7000-8000-000000000001';
const OTHER_ID = '0190f0f0-0000-7000-8000-000000000002';

function run(internalApi: InternalApi) {
  const captured = captureLogger();
  const outcome = publishScheduledContentJob.run(
    {
      id: '1',
      name: 'publish-scheduled-content',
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
      internalApi,
      website: null,
      now: () => new Date(),
    },
    new AbortController().signal,
  );
  return { outcome, lines: captured.lines };
}

function answering(result: ScheduledPublishResult, calls: AbortSignal[] = []): InternalApi {
  return {
    ...unusedInternalApi(),
    publishScheduled: (signal) => {
      calls.push(signal);
      return Promise.resolve(result);
    },
  };
}

describe('publish-scheduled-content', () => {
  it('asks the API once and logs what it published and skipped', async () => {
    const calls: AbortSignal[] = [];
    const { outcome, lines } = run(answering({ published: [GAME_ID], skipped: [OTHER_ID] }, calls));
    await outcome;
    expect(calls).toHaveLength(1);
    expect(lines.find((line) => line.msg === 'scheduled games handled')).toMatchObject({
      published: [GAME_ID],
      skipped: [OTHER_ID],
    });
  });

  it('logs nothing extra on a quiet minute', async () => {
    const { outcome, lines } = run(answering({ published: [], skipped: [] }));
    await outcome;
    expect(lines.some((line) => line.msg === 'scheduled games handled')).toBe(false);
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { outcome } = run({
      ...unusedInternalApi(),
      publishScheduled: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    await expect(outcome).rejects.toThrow('ECONNREFUSED');
  });
});
