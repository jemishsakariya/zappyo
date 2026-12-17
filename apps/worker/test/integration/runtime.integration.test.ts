import { tmpdir } from 'node:os';
/**
 * The worker on real BullMQ queues in Redis (kyp/backend/plans/phase-1-foundation.md, P1-BE-19).
 */
import type { ErrorMonitor } from '@zappyo/monitoring';
import { createNodeMonitor } from '@zappyo/monitoring/node';
import { createRecordingTransport } from '@zappyo/monitoring/testing';
import { defineJobSpec, type JobSpec } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { defineJob, type JobDefinition } from '#src/common/define-job.js';
import { createWorkerRuntime, type WorkerRuntime } from '#src/common/runtime.js';
import { registerSchedules } from '#src/common/scheduler.js';
import { DEFAULT_CONCURRENCY } from '#src/config/config.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  type CapturedLogger,
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
  useTestQueues,
  waitForState,
} from '#test/helpers/test-worker.js';

const database = useTestDatabase();
const queues = useTestQueues();

function testSpec(
  name: string,
  overrides: Partial<Pick<JobSpec, 'attempts' | 'backoff' | 'timeoutMs'>> = {},
): JobSpec<z.ZodObject<{ n: z.ZodNumber }>> {
  return defineJobSpec({
    name,
    queue: 'maintenance',
    payload: z.object({ n: z.number() }),
    attempts: 3,
    backoff: { type: 'fixed', delayMs: 50 },
    timeoutMs: 5_000,
    ...overrides,
  });
}

function runtimeWith(
  jobs: readonly JobDefinition[],
  captured: CapturedLogger,
  shutdownTimeoutMs = 5_000,
  monitor?: ErrorMonitor,
): WorkerRuntime {
  return createWorkerRuntime({
    redisUrl: queues.redisUrl,
    prefix: queues.prefix,
    services: {
      logger: captured.logger,
      database: database.client,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website: null,
      ...(monitor === undefined ? {} : { monitor }),
      now: () => new Date(),
    },
    jobs,
    concurrency: DEFAULT_CONCURRENCY,
    shutdownTimeoutMs,
    queues: ['maintenance'],
  });
}

describe('the worker runtime', () => {
  it('runs a job added by a producer, and its request id appears in the log', async () => {
    const captured = captureLogger();
    const spec = testSpec('echo');
    const seen: number[] = [];
    const runtime = runtimeWith(
      [
        defineJob(spec, async ({ n }) => {
          seen.push(n);
          return Promise.resolve();
        }),
      ],
      captured,
    );
    await runtime.start();

    const job = await queues.add(spec, { n: 7 }, 'req-from-api');
    await waitForState(queues.queue('maintenance'), job.id ?? '', ['completed']);
    await runtime.close();

    expect(seen).toEqual([7]);
    expect(captured.lines.find((line) => line['msg'] === 'job finished')).toMatchObject({
      jobName: 'echo',
      requestId: 'req-from-api',
      jobId: job.id,
    });
  });

  it('retries a thrown error with backoff and then succeeds', async () => {
    const captured = captureLogger();
    const spec = testSpec('flaky');
    const startedAt: number[] = [];
    const runtime = runtimeWith(
      [
        defineJob(spec, async () => {
          startedAt.push(Date.now());
          if (startedAt.length < 3) {
            throw new Error('storage had a bad moment');
          }
          return Promise.resolve();
        }),
      ],
      captured,
    );
    await runtime.start();

    const job = await queues.add(spec, { n: 1 });
    const done = await waitForState(queues.queue('maintenance'), job.id ?? '', ['completed']);
    await runtime.close();

    expect(startedAt).toHaveLength(3);
    expect(done.attemptsMade).toBe(3);
    const [first = 0, second = 0] = startedAt;
    expect(second - first).toBeGreaterThanOrEqual(45);
  });

  it('puts a job that used all its attempts in the failed set and logs it at error', async () => {
    const captured = captureLogger();
    const spec = testSpec('always-fails', { attempts: 2 });
    const runtime = runtimeWith(
      [defineJob(spec, () => Promise.reject(new Error('mail server is down')))],
      captured,
    );
    await runtime.start();

    const job = await queues.add(spec, { n: 1 });
    const failed = await waitForState(queues.queue('maintenance'), job.id ?? '', ['failed']);
    await runtime.close();

    expect(failed.attemptsMade).toBe(2);
    expect(failed.failedReason).toBe('mail server is down');
    expect(
      captured.lines.find((line) => line['msg'] === 'job failed and will not be retried'),
    ).toMatchObject({ level: 'error', jobName: 'always-fails' });
  });

  it('reports a job to the error tracker once, when it fails for good, with its ids (P8-BE-12)', async () => {
    const captured = captureLogger();
    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({
      dsn: 'https://public@sentry.zappyo.test/4',
      environment: 'test',
      release: null,
      service: 'worker',
      transport: recording.transport,
    });
    const spec = testSpec('fails-twice', { attempts: 2 });
    const runtime = runtimeWith(
      [defineJob(spec, () => Promise.reject(new Error('mail server is down')))],
      captured,
      5_000,
      monitor,
    );
    await runtime.start();

    const job = await queues.add(spec, { n: 1 }, 'req-from-api');
    await waitForState(queues.queue('maintenance'), job.id ?? '', ['failed']);
    await runtime.close();
    await monitor.close(2_000);

    expect(recording.events).toHaveLength(1);
    expect(recording.events[0]?.exception?.values?.[0]?.value).toBe('mail server is down');
    expect(recording.events[0]?.tags).toMatchObject({
      service: 'worker',
      jobId: job.id,
      jobName: 'fails-twice',
      queue: 'maintenance',
      attempts: 2,
      requestId: 'req-from-api',
    });
  });

  it('does not retry a job whose payload is not valid', async () => {
    const captured = captureLogger();
    const spec = testSpec('strict');
    const runtime = runtimeWith([defineJob(spec, () => Promise.resolve())], captured);
    await runtime.start();

    const job = await queues
      .queue('maintenance')
      .add('strict', { payload: { n: 'seven' }, requestId: null }, { attempts: 5 });
    const failed = await waitForState(queues.queue('maintenance'), job.id ?? '', ['failed']);
    await runtime.close();
    expect(failed.attemptsMade).toBe(1);
  });

  it('waits for a running job before it stops', async () => {
    const captured = captureLogger();
    const spec = testSpec('slow');
    let isFinished = false;
    const runtime = runtimeWith(
      [
        defineJob(spec, async () => {
          await new Promise((resolve) => setTimeout(resolve, 400));
          isFinished = true;
        }),
      ],
      captured,
    );
    await runtime.start();

    const job = await queues.add(spec, { n: 1 });
    await waitForState(queues.queue('maintenance'), job.id ?? '', ['active']);
    await runtime.close();

    expect(isFinished).toBe(true);
    expect(await (await queues.queue('maintenance').getJob(job.id ?? ''))?.getState()).toBe(
      'completed',
    );
  });

  it('registers a schedule once, however often it is registered', async () => {
    const captured = captureLogger();
    const spec = testSpec('nightly');
    for (let start = 0; start < 2; start += 1) {
      await registerSchedules({
        redisUrl: queues.redisUrl,
        prefix: queues.prefix,
        schedules: [{ spec, pattern: '0 3 * * *' }],
        logger: captured.logger,
      });
    }
    const schedulers = await queues.queue('maintenance').getJobSchedulers();
    expect(schedulers.map((scheduler) => scheduler.key)).toEqual(['nightly']);
  });
});
