/**
 * Reads the job queues for the admin's System screens (P7-BE-08; kyp/backend/api-design.md, system). It
 * only reads: counts per queue, and pages of jobs with their named fields. It never returns a payload: a
 * `send-email` payload holds one-time links (kyp/backend/jobs-and-worker.md section 6), so the ids a job
 * works on are read out of it by name and the rest is dropped here.
 *
 * Queues connect on the first read. If Redis cannot be reached the request fails with `503`.
 */
import {
  QUEUE_NAMES,
  SYSTEM_JOB_STATES,
  type QueueName,
  type SystemJobState,
  type SystemQueue,
} from '@zappyo/validation';
import { Queue, type Job, type JobType } from 'bullmq';
import type { Logger } from 'pino';

import { ServiceUnavailableError } from '../errors/index.js';

/** A job as the inspector reads it: never the payload, only what `toSystemJob` may show. */
export interface InspectedJob {
  id: string;
  queue: QueueName;
  name: string;
  state: SystemJobState;
  attemptsMade: number;
  maxAttempts: number;
  createdAt: Date;
  processedAt: Date | null;
  finishedAt: Date | null;
  failedReason: string | null;
  /** The ids the payload names, when they are strings; nothing else of it. */
  payloadIds: { gameId: unknown; buildId: unknown; submissionId: unknown };
}

export interface JobFilter {
  queue?: QueueName | undefined;
  state?: SystemJobState | undefined;
}

export interface QueueInspector {
  /** Every queue's counts, in `QUEUE_NAMES` order. */
  counts(): Promise<SystemQueue[]>;
  /** One page of jobs, newest first, and how many match. */
  listJobs(
    filter: JobFilter,
    window: { skip: number; take: number },
  ): Promise<{ items: InspectedJob[]; total: number }>;
  close(): Promise<void>;
}

/**
 * The BullMQ lists behind each state we show. Waiting includes prioritised jobs; a paused queue keeps its
 * jobs in the waiting list (BullMQ 6), so they count as waiting too.
 */
const LISTS_OF_STATE: Readonly<Record<SystemJobState, readonly JobType[]>> = {
  WAITING: ['wait', 'prioritized'],
  ACTIVE: ['active'],
  DELAYED: ['delayed'],
  FAILED: ['failed'],
  COMPLETED: ['completed'],
};

/** Each read gives up after this long, so a slow Redis cannot hold the admin's page. */
const READ_TIMEOUT_MS = 5_000;

export interface QueueInspectorOptions {
  redisUrl: string;
  /** BullMQ key prefix (`queuePrefixOf`): the worker's. */
  prefix: string;
  logger: Logger;
}

export function createQueueInspector({
  redisUrl,
  prefix,
  logger,
}: QueueInspectorOptions): QueueInspector {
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

  async function read<Result>(work: () => Promise<Result>): Promise<Result> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        work(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Reading the job queues took too long.'));
          }, READ_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      logger.error({ err: error }, 'could not read the job queues');
      throw new ServiceUnavailableError(
        'SERVICE_UNAVAILABLE',
        'The job queues cannot be read right now. Try again in a moment.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function countsOf(name: QueueName): Promise<SystemQueue> {
    const queue = queueOf(name);
    const counts = await queue.getJobCounts(
      'wait',
      'prioritized',
      'active',
      'delayed',
      'failed',
      'completed',
    );
    const count = (type: string): number => counts[type] ?? 0;
    return {
      queue: name,
      waiting: count('wait') + count('prioritized'),
      active: count('active'),
      delayed: count('delayed'),
      failed: count('failed'),
      completed: count('completed'),
      isPaused: await queue.isPaused(),
    };
  }

  async function jobsOf(name: QueueName, state: SystemJobState, limit: number) {
    const lists = LISTS_OF_STATE[state];
    const queue = queueOf(name);
    const [jobs, total] = await Promise.all([
      queue.getJobs([...lists], 0, limit - 1, false),
      queue.getJobCountByTypes(...lists),
    ]);
    return { jobs: jobs.map((job) => inspect(job, name, state)), total };
  }

  return {
    counts: () => read(() => Promise.all(QUEUE_NAMES.map(countsOf))),

    listJobs: ({ queue, state }, { skip, take }) =>
      read(async () => {
        const pairs = (queue === undefined ? QUEUE_NAMES : [queue]).flatMap((name) =>
          (state === undefined ? SYSTEM_JOB_STATES : [state]).map((one) => ({ name, state: one })),
        );
        // Each list gives its newest `skip + take`; together they hold the page's jobs.
        const parts = await Promise.all(
          pairs.map((pair) => jobsOf(pair.name, pair.state, skip + take)),
        );
        const items = parts
          .flatMap((part) => part.jobs)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
          .slice(skip, skip + take);
        return { items, total: parts.reduce((sum, part) => sum + part.total, 0) };
      }),

    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    },
  };
}

function inspect(job: Job, queue: QueueName, state: SystemJobState): InspectedJob {
  const payload: unknown =
    typeof job.data === 'object' && job.data !== null ? Reflect.get(job.data, 'payload') : null;
  const field = (name: string): unknown =>
    typeof payload === 'object' && payload !== null ? Reflect.get(payload, name) : undefined;
  return {
    id: job.id ?? '',
    queue,
    name: job.name,
    state,
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts.attempts ?? 1,
    createdAt: new Date(job.timestamp),
    processedAt: job.processedOn === undefined ? null : new Date(job.processedOn),
    finishedAt: job.finishedOn === undefined ? null : new Date(job.finishedOn),
    failedReason: job.failedReason === '' ? null : (job.failedReason ?? null),
    payloadIds: {
      gameId: field('gameId'),
      buildId: field('buildId'),
      submissionId: field('submissionId'),
    },
  };
}
