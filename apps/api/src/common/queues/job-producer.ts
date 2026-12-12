/**
 * Adds jobs for the worker (kyp/backend/jobs-and-worker.md section 6). The API never imports worker code:
 * both sides share the job specs in `@zappyo/validation`. The payload is checked with the same schema the
 * worker uses, the job gets the spec's retry settings and stable id, and carries the request id so the
 * worker's log lines can be traced back to the request.
 *
 * Add a job only after the transaction that it depends on has committed. If Redis cannot be reached the
 * request fails with `503 SERVICE_UNAVAILABLE`.
 */
import { JOB_RETENTION, type JobEnvelope, type JobSpec, type QueueName } from '@zappyo/validation';
import { Queue } from 'bullmq';
import type { Logger } from 'pino';
import type { z } from 'zod';

import { ServiceUnavailableError } from '../errors/index.js';

export interface JobProducer {
  /** Returns the job id. */
  enqueue<Payload extends z.ZodType>(
    spec: JobSpec<Payload>,
    payload: z.infer<Payload>,
    options: EnqueueOptions,
  ): Promise<string>;
  close(): Promise<void>;
}

export interface EnqueueOptions {
  requestId: string | null;
  /**
   * A stable job id is kept by BullMQ after the job finishes (completed for 24 hours, failed for 14 days),
   * and adding the same id again is ignored. Set this to run the work again: a finished job with the same
   * id is removed first. A job still waiting or running is kept, so the work is never queued twice.
   */
  replaceFinished?: boolean;
  /**
   * Waits this long before the job may run. For a job added inside a transaction, so the worker does not
   * read the rows before the commit (decision BE-0012).
   */
  delayMs?: number;
}

export interface JobProducerOptions {
  redisUrl: string;
  /** BullMQ key prefix (`queuePrefixOf`): the worker must use the same one. */
  prefix: string;
  logger: Logger;
}

/** A failed add waits at most this long before the request gives up. */
const ADD_TIMEOUT_MS = 3_000;

export function createJobProducer({ redisUrl, prefix, logger }: JobProducerOptions): JobProducer {
  const queues = new Map<QueueName, Queue>();

  function queueOf(name: QueueName): Queue {
    const existing = queues.get(name);
    if (existing !== undefined) {
      return existing;
    }
    const queue = new Queue(name, {
      connection: { url: redisUrl, enableOfflineQueue: false, maxRetriesPerRequest: 1 },
      prefix,
    });
    queue.on('error', (error) => {
      logger.warn({ err: error, queue: name }, 'job queue connection error');
    });
    queues.set(name, queue);
    return queue;
  }

  return {
    async enqueue(spec, payload, { requestId, replaceFinished = false, delayMs }) {
      const checked = spec.payload.parse(payload);
      const data: JobEnvelope = { payload: checked, requestId };
      const jobId = spec.jobId?.(checked);
      const queue = queueOf(spec.queue);
      let timer: NodeJS.Timeout | undefined;
      try {
        const job = await Promise.race([
          (async () => {
            if (replaceFinished && jobId !== undefined) {
              await removeFinishedJob(queue, jobId);
            }
            return queue.add(spec.name, data, {
              attempts: spec.attempts,
              backoff: { type: spec.backoff.type, delay: spec.backoff.delayMs },
              ...(jobId === undefined ? {} : { jobId }),
              ...(delayMs === undefined ? {} : { delay: delayMs }),
              ...JOB_RETENTION,
            });
          })(),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              reject(new Error('Adding the job took too long.'));
            }, ADD_TIMEOUT_MS);
          }),
        ]);
        return job.id ?? '';
      } catch (error) {
        logger.error({ err: error, jobName: spec.name }, 'could not add a job');
        throw new ServiceUnavailableError(
          'SERVICE_UNAVAILABLE',
          'The service is busy. Please try again in a moment.',
        );
      } finally {
        clearTimeout(timer);
      }
    },

    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    },
  };
}

async function removeFinishedJob(queue: Queue, jobId: string): Promise<void> {
  const existing = await queue.getJob(jobId);
  if (existing === undefined) {
    return;
  }
  const state = await existing.getState();
  if (state === 'completed' || state === 'failed') {
    await existing.remove();
  }
}
