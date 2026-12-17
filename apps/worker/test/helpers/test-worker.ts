/**
 * Helpers for worker tests: a queue prefix of the file's own (so files never share queues), a producer
 * that adds jobs the way the API does, a logger whose lines the test can read, and polling until a job
 * reaches a state.
 */
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';

import { createStorage, parseStorageConfig, type Storage } from '@zappyo/storage';
import {
  JOB_RETENTION,
  queuePrefixOf,
  type JobEnvelope,
  type JobSpec,
  type QueueName,
} from '@zappyo/validation';
import { Queue, type Job } from 'bullmq';
import type { Logger } from 'pino';
import { afterAll, inject } from 'vitest';
import type { z } from 'zod';

import { createLogger } from '../../src/common/logger/logger.js';
import type { EmailTransport, OutgoingEmail } from '../../src/email/transport.js';
import type { InternalApi } from '../../src/common/internal-api.js';
import {
  createClamavClient,
  type ClamavClient,
} from '../../src/security-scanning/clamav-client.js';

/**
 * A storage client for an address nobody listens on, for jobs that never touch files. The S3 client
 * connects only on its first request, so it costs nothing.
 */
export function unusedStorage(): Storage {
  return createStorage(
    parseStorageConfig({
      STORAGE_ENDPOINT: 'http://127.0.0.1:1',
      STORAGE_REGION: 'garage',
      STORAGE_ACCESS_KEY_ID: 'GK-unused',
      STORAGE_SECRET_ACCESS_KEY: 'unused',
      STORAGE_FORCE_PATH_STYLE: 'true',
      STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.test',
      GAME_DOMAIN: 'play.zappyo.test',
      GAME_DOMAIN_PROTOCOL: 'https',
    }),
  );
}

/** A ClamAV client for an address nobody listens on, for jobs that never scan. */
export function unusedClamav(): ClamavClient {
  return createClamavClient({ host: '127.0.0.1', port: 1, timeoutMs: 1_000 });
}

/** An API client for jobs that never call the API: any call fails, as an unreachable API would. */
export function unusedInternalApi(): InternalApi {
  return {
    publishScheduled: () => Promise.reject(new Error('This test does not call the API.')),
    publishScheduledPages: () => Promise.reject(new Error('This test does not call the API.')),
    publishScheduledPosts: () => Promise.reject(new Error('This test does not call the API.')),
    queueExternalChecks: () => Promise.reject(new Error('This test does not call the API.')),
    checkExternalUrl: () => Promise.reject(new Error('This test does not call the API.')),
    purgeInactiveBuilds: () => Promise.reject(new Error('This test does not call the API.')),
    purgeBinnedGames: () => Promise.reject(new Error('This test does not call the API.')),
    requeueStuckBuilds: () => Promise.reject(new Error('This test does not call the API.')),
    buildSeoReports: () => Promise.reject(new Error('This test does not call the API.')),
    submissionScanFinished: () => Promise.reject(new Error('This test does not call the API.')),
    requeueStuckSubmissionScans: () =>
      Promise.reject(new Error('This test does not call the API.')),
    refreshGameRankings: () => Promise.reject(new Error('This test does not call the API.')),
  };
}

/** A storage client for the local Garage (`inject('storageEnv')`), closed after the file's tests. */
export function useTestStorage(): Storage {
  const storage = createStorage(parseStorageConfig(inject('storageEnv')));
  afterAll(() => {
    storage.close();
  });
  return storage;
}

/** An email transport that keeps every email in memory. */
export function captureEmails(): { transport: EmailTransport; sent: OutgoingEmail[] } {
  const sent: OutgoingEmail[] = [];
  return {
    sent,
    transport: {
      send(email) {
        sent.push(email);
        return Promise.resolve();
      },
    },
  };
}

export interface CapturedLogger {
  logger: Logger;
  lines: Array<Record<string, unknown>>;
}

export function captureLogger(): CapturedLogger {
  const lines: Array<Record<string, unknown>> = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      const parsed: unknown = JSON.parse(chunk.toString());
      if (typeof parsed === 'object' && parsed !== null) {
        lines.push(Object.fromEntries(Object.entries(parsed)));
      }
      done();
    },
  });
  return { logger: createLogger({ level: 'info', destination }), lines };
}

export interface TestQueues {
  readonly prefix: string;
  readonly redisUrl: string;
  queue(name: QueueName): Queue;
  /** Add a job the way the API's producer does. */
  add<Payload extends z.ZodType>(
    spec: JobSpec<Payload>,
    payload: z.infer<Payload>,
    requestId?: string | null,
  ): Promise<Job>;
}

export function useTestQueues(): TestQueues {
  const prefix = queuePrefixOf('test', `w${randomUUID().replaceAll('-', '').slice(0, 12)}`);
  const queues = new Map<QueueName, Queue>();

  function queue(name: QueueName): Queue {
    const existing = queues.get(name);
    if (existing !== undefined) {
      return existing;
    }
    const created = new Queue(name, { connection: { url: inject('redisUrl') }, prefix });
    queues.set(name, created);
    return created;
  }

  afterAll(async () => {
    for (const created of queues.values()) {
      await created.obliterate({ force: true });
      await created.close();
    }
  });

  return {
    prefix,
    get redisUrl() {
      return inject('redisUrl');
    },
    queue,
    async add(spec, payload, requestId = null) {
      const data: JobEnvelope = { payload, requestId };
      return queue(spec.queue).add(spec.name, data, {
        attempts: spec.attempts,
        backoff: { type: spec.backoff.type, delay: spec.backoff.delayMs },
        ...(spec.jobId === undefined ? {} : { jobId: spec.jobId(payload) }),
        ...JOB_RETENTION,
      });
    },
  };
}

/** Wait until the job is in one of the states, or fail after `timeoutMs`. */
export async function waitForState(
  queue: Queue,
  jobId: string,
  states: readonly string[],
  timeoutMs = 10_000,
): Promise<Job> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    // The state first, the job after: read the other way round, a job that finishes in between comes back
    // with its old fields (an `attemptsMade` one short).
    if (states.includes(await queue.getJobState(jobId))) {
      const job = await queue.getJob(jobId);
      if (job !== undefined) {
        return job;
      }
    }
    if (Date.now() > deadline) {
      throw new Error(`Job ${jobId} did not reach ${states.join(' or ')} in ${timeoutMs} ms.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
