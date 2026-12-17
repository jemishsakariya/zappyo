/**
 * Starts one BullMQ worker per queue and stops them gracefully (kyp/backend/jobs-and-worker.md
 * sections 2 and 7). Used by main.ts and by the integration tests.
 */
import { DISABLED_MONITOR } from '@zappyo/monitoring';
import { JobEnvelopeSchema, QUEUE_NAMES, type QueueName } from '@zappyo/validation';
import { UnrecoverableError, Worker, type Job } from 'bullmq';

import type { JobDefinition, JobServices } from './define-job.js';

export interface WorkerRuntimeOptions {
  redisUrl: string;
  /** BullMQ key prefix (`queuePrefixOf`). */
  prefix: string;
  services: JobServices;
  jobs: readonly JobDefinition[];
  concurrency: Readonly<Record<QueueName, number>>;
  /** How long `close()` waits for running jobs before it stops them. */
  shutdownTimeoutMs: number;
  /** Only these queues; all five when left out. */
  queues?: readonly QueueName[];
}

export interface WorkerRuntime {
  /** Resolves once every queue worker is connected and taking jobs. */
  start(): Promise<void>;
  /** Stop taking jobs, let running ones finish (up to the timeout), then disconnect. */
  close(): Promise<void>;
}

/**
 * True when BullMQ will not run the job again: its last attempt failed, or it threw `UnrecoverableError`
 * (an invalid payload, an unknown job), which BullMQ never retries.
 */
export function isFinalFailure(job: Pick<Job, 'attemptsMade' | 'opts'>, error: Error): boolean {
  return error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
}

export function createWorkerRuntime({
  redisUrl,
  prefix,
  services,
  jobs,
  concurrency,
  shutdownTimeoutMs,
  queues = QUEUE_NAMES,
}: WorkerRuntimeOptions): WorkerRuntime {
  const byName = new Map(jobs.map((job) => [job.spec.name, job]));
  const shutdown = new AbortController();
  const logger = services.logger;
  const monitor = services.monitor ?? DISABLED_MONITOR;

  const workers = queues.map((queue) => {
    const worker = new Worker(
      queue,
      async (job: Job) => {
        const definition = byName.get(job.name);
        if (definition?.spec.queue !== queue) {
          throw new UnrecoverableError(`No job named ${job.name} runs on the ${queue} queue.`);
        }
        await definition.run(job, services, shutdown.signal);
      },
      {
        connection: { url: redisUrl, maxRetriesPerRequest: null },
        prefix,
        concurrency: concurrency[queue],
        autorun: false,
      },
    );
    worker.on('failed', (job, error) => {
      if (job === undefined || !isFinalFailure(job, error)) {
        return;
      }
      logger.error(
        { err: error, jobId: job.id, jobName: job.name, queue, attempts: job.attemptsMade },
        'job failed and will not be retried',
      );
      // BE-0040: the error tracker hears of the final failure only, never of an attempt that will be retried.
      const envelope = JobEnvelopeSchema.safeParse(job.data);
      monitor.captureError(error, {
        tags: {
          jobId: job.id ?? 'unknown',
          jobName: job.name,
          queue,
          attempts: job.attemptsMade,
          requestId: (envelope.success ? envelope.data.requestId : null) ?? 'none',
        },
      });
    });
    worker.on('error', (error) => {
      logger.error({ err: error, queue }, 'queue worker error');
    });
    return worker;
  });

  return {
    async start() {
      for (const worker of workers) {
        void worker.run();
      }
      await Promise.all(workers.map((worker) => worker.waitUntilReady()));
      logger.info({ queues }, 'worker started');
    },

    async close() {
      logger.info('worker stopping: waiting for running jobs');
      let timer: NodeJS.Timeout | undefined;
      const timedOut = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => {
          resolve('timeout');
        }, shutdownTimeoutMs);
      });
      const result = await Promise.race([
        Promise.all(workers.map((worker) => worker.close())).then(() => 'done' as const),
        timedOut,
      ]);
      clearTimeout(timer);
      if (result === 'timeout') {
        logger.warn('running jobs did not finish in time; stopping them');
        shutdown.abort(new Error('The worker is shutting down.'));
        await Promise.all(workers.map((worker) => worker.close(true)));
      }
      logger.info('worker stopped');
    },
  };
}
