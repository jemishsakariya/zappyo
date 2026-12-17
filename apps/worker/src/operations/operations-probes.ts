/**
 * How `check-operations-health` reads the system (P8-BE-12): the job queues through BullMQ, failed builds
 * from the database (the table the admin's System screen reads), disk space with `statfs`, the backup
 * marker's change time, the certificate file, and ClamAV's `VERSION`. Only reads; never a job's payload.
 */
import { X509Certificate } from 'node:crypto';
import { readFile, stat, statfs } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { DatabaseClient } from '@zappyo/database';
import { QUEUE_NAMES, type QueueName } from '@zappyo/validation';
import { Queue } from 'bullmq';
import type { Logger } from 'pino';

import type { ClamavClient } from '../security-scanning/clamav-client.js';
import type { OperationsProbes, QueueHealth } from './operations-checks.js';

export interface ClosableOperationsProbes extends OperationsProbes {
  /** Disconnects the queue connections. */
  close(): Promise<void>;
}

export interface OperationsProbesOptions {
  redisUrl: string;
  /** BullMQ key prefix (`queuePrefixOf`): the worker's own. */
  prefix: string;
  database: DatabaseClient;
  clamav: ClamavClient;
  logger: Logger;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** The disk space of the folder, or of its nearest parent that exists (the temp folder may not yet). */
async function diskSpaceOf(path: string): Promise<{ freeBytes: number; totalBytes: number }> {
  try {
    const space = await statfs(path);
    return { freeBytes: space.bavail * space.bsize, totalBytes: space.blocks * space.bsize };
  } catch (error) {
    const parent = dirname(path);
    if (isMissing(error) && parent !== path) {
      return diskSpaceOf(parent);
    }
    throw error;
  }
}

export function createOperationsProbes({
  redisUrl,
  prefix,
  database,
  clamav,
  logger,
}: OperationsProbesOptions): ClosableOperationsProbes {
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

  async function healthOf(name: QueueName, since: Date, failedLimit: number): Promise<QueueHealth> {
    const queue = queueOf(name);
    const counts = await queue.getJobCounts('wait', 'prioritized');
    const [oldest] = await queue.getJobs(['wait'], 0, 0, true);
    // The newest failures first: only as many as the threshold are read.
    const failed = await queue.getJobs(['failed'], 0, failedLimit - 1, false);
    return {
      queue: name,
      waiting: (counts.wait ?? 0) + (counts.prioritized ?? 0),
      isPaused: await queue.isPaused(),
      oldestWaitingSince:
        oldest === undefined ? null : new Date(oldest.timestamp + (oldest.opts.delay ?? 0)),
      failedSince: failed.filter((job) => (job.finishedOn ?? 0) >= since.getTime()).length,
    };
  }

  return {
    queues: (since, failedLimit) =>
      Promise.all(QUEUE_NAMES.map((name) => healthOf(name, since, failedLimit))),

    failedBuildsSince: (since) =>
      database.gameBuild.count({ where: { status: 'FAILED', updatedAt: { gte: since } } }),

    diskSpace: diskSpaceOf,

    async modifiedAt(path) {
      try {
        return (await stat(path)).mtime;
      } catch (error) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },

    async certificateExpiresAt(path) {
      // The first certificate of the file: the server's own in a full chain.
      return new X509Certificate(await readFile(path)).validToDate;
    },

    async clamavSignaturesBuiltAt() {
      return (await clamav.version()).signaturesBuiltAt;
    },

    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    },
  };
}
