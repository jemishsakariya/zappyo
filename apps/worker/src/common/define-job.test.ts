import { tmpdir } from 'node:os';
import { createDatabaseClient } from '@zappyo/database';
import { defineJobSpec } from '@zappyo/validation';
import { UnrecoverableError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { defineJob, JobTimeoutError, type JobServices } from './define-job.js';

/** Prisma connects on the first query only; these handlers never query. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});

const SPEC = defineJobSpec({
  name: 'test-job',
  queue: 'maintenance',
  payload: z.object({ thingId: z.string() }),
  attempts: 3,
  backoff: { type: 'fixed', delayMs: 10 },
  timeoutMs: 200,
});

function services(): JobServices & { lines: Array<Record<string, unknown>> } {
  const { logger, lines } = captureLogger();
  return {
    logger,
    database: UNUSED_DATABASE,
    email: captureEmails().transport,
    storage: unusedStorage(),
    clamav: unusedClamav(),
    tempDir: tmpdir(),
    internalApi: unusedInternalApi(),
    website: null,
    now: () => new Date(),
    lines,
  };
}

describe('defineJob', () => {
  it('refuses a bad payload without calling the handler and without a retry', async () => {
    const handler = vi.fn(() => Promise.resolve());
    const job = defineJob(SPEC, handler);
    const run = job.run(
      {
        id: '1',
        name: 'test-job',
        data: { payload: { thingId: 7 }, requestId: 'req-1' },
        attemptsMade: 0,
      },
      services(),
      new AbortController().signal,
    );
    await expect(run).rejects.toBeInstanceOf(UnrecoverableError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('gives the handler the parsed payload and a logger that carries the job and request ids', async () => {
    const context = services();
    const job = defineJob(SPEC, async (payload, { logger, attempt, requestId }) => {
      logger.info({ thingId: payload.thingId, attempt, requestId }, 'handled');
      return Promise.resolve();
    });
    await job.run(
      {
        id: '42',
        name: 'test-job',
        data: { payload: { thingId: 'a' }, requestId: 'req-9' },
        attemptsMade: 1,
      },
      context,
      new AbortController().signal,
    );
    expect(context.lines.find((line) => line['msg'] === 'handled')).toMatchObject({
      jobId: '42',
      jobName: 'test-job',
      requestId: 'req-9',
      attempt: 2,
      thingId: 'a',
    });
    expect(context.lines.map((line) => line['msg'])).toEqual([
      'job started',
      'handled',
      'job finished',
    ]);
  });

  it('stops a job at its timeout', async () => {
    const job = defineJob(SPEC, () => new Promise<void>((resolve) => setTimeout(resolve, 5_000)));
    await expect(
      job.run(
        {
          id: '1',
          name: 'test-job',
          data: { payload: { thingId: 'a' }, requestId: null },
          attemptsMade: 0,
        },
        services(),
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(JobTimeoutError);
  });
});
