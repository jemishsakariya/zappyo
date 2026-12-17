/**
 * The helper every job uses (kyp/backend/jobs-and-worker.md section 3): it checks the payload against the
 * job's schema, gives the handler a logger that carries `jobId`, `jobName`, `requestId` and `attempt`,
 * logs start and end, and stops the job at its timeout.
 *
 * A payload that does not match is a permanent error (`UnrecoverableError`): retrying cannot fix it. Any
 * other error is thrown on, and BullMQ retries it with the job's backoff.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { ErrorMonitor } from '@zappyo/monitoring';
import type { Storage } from '@zappyo/storage';
import { JobEnvelopeSchema, type JobSpec } from '@zappyo/validation';
import { UnrecoverableError } from 'bullmq';
import type { Logger } from 'pino';
import type { z } from 'zod';

import type { EmailTransport } from '../email/transport.js';

import type { AnalyticsBuffer } from '../analytics/analytics-buffer.js';
import type { OperationsConfig } from '../config/config.js';
import type { OperationsProbes } from '../operations/operations-checks.js';
import type { ClamavClient } from '../security-scanning/clamav-client.js';
import type { EdgeCache } from './edge-cache.js';
import type { InternalApi } from './internal-api.js';
import type { Website } from './website.js';

/** What the worker gives every job. */
export interface JobServices {
  logger: Logger;
  database: DatabaseClient;
  email: EmailTransport;
  /** File storage (kyp/backend/storage.md). */
  storage: Storage;
  /** The malware scanner (kyp/backend/game-pipeline.md section 6). */
  clamav: ClamavClient;
  /** A private local folder for work files, such as builds being processed. */
  tempDir: string;
  /** The API's `/internal/*` routes (decision BE-0010). */
  internalApi: InternalApi;
  /** The website's cache refresh endpoint; `null` when `WEB_INTERNAL_URL` is not set. */
  website: Website | null;
  /**
   * The Redis list of analytics events the API fills (P7-BE-04). Only `flush-event-buffer` reads it; tests of
   * other jobs leave it out.
   */
  analyticsBuffer?: AnalyticsBuffer;
  /**
   * The error tracker (BE-0040): jobs that fail for good, and the operations health check's problems. Tests
   * leave it out: nothing is reported.
   */
  monitor?: ErrorMonitor;
  /**
   * Cloudflare's cache purge (P8-PL-05), from `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN`. Left out
   * when no CDN is configured; only `disable-game-origin` uses it.
   */
  edgeCache?: EdgeCache;
  /** What `check-operations-health` reads (P8-BE-12). Only that job uses it; tests of others leave it out. */
  operations?: { config: OperationsConfig; probes: OperationsProbes };
  now: () => Date;
}

export interface JobContext extends JobServices {
  jobId: string;
  /** 1 on the first run. */
  attempt: number;
  requestId: string | null;
  /** Aborted at the timeout and when the worker shuts down: long jobs check it between steps. */
  signal: AbortSignal;
}

/** The parts of a BullMQ job that `run` reads. */
export interface QueuedJob {
  id?: string | undefined;
  name: string;
  data: unknown;
  attemptsMade: number;
}

export interface JobDefinition {
  spec: JobSpec;
  run(job: QueuedJob, services: JobServices, shutdown: AbortSignal): Promise<void>;
}

export class JobTimeoutError extends Error {
  constructor(jobName: string, timeoutMs: number) {
    super(`Job ${jobName} took longer than ${timeoutMs} ms.`);
    this.name = 'JobTimeoutError';
  }
}

export function defineJob<Payload extends z.ZodType>(
  spec: JobSpec<Payload>,
  handler: (payload: z.infer<Payload>, context: JobContext) => Promise<void>,
): JobDefinition {
  return {
    spec,
    async run(job, services, shutdown) {
      const envelope = JobEnvelopeSchema.safeParse(job.data);
      const requestId = envelope.success ? envelope.data.requestId : null;
      const logger = services.logger.child({
        jobId: job.id,
        jobName: spec.name,
        requestId,
        attempt: job.attemptsMade + 1,
      });
      const payload = spec.payload.safeParse(envelope.success ? envelope.data.payload : undefined);
      if (!payload.success) {
        logger.error({ issues: payload.error.issues }, 'job payload is not valid; not retried');
        throw new UnrecoverableError(`Invalid payload for job ${spec.name}.`);
      }

      const timeout = new AbortController();
      const timer = setTimeout(() => {
        timeout.abort(new JobTimeoutError(spec.name, spec.timeoutMs));
      }, spec.timeoutMs);
      const signal = AbortSignal.any([timeout.signal, shutdown]);
      const startedAt = Date.now();
      logger.info('job started');
      try {
        await Promise.race([
          handler(payload.data, {
            ...services,
            logger,
            jobId: job.id ?? '',
            attempt: job.attemptsMade + 1,
            requestId,
            signal,
          }),
          new Promise<never>((_resolve, reject) => {
            timeout.signal.addEventListener('abort', () => {
              reject(
                timeout.signal.reason instanceof Error
                  ? timeout.signal.reason
                  : new Error('timeout'),
              );
            });
          }),
        ]);
        logger.info({ durationMs: Date.now() - startedAt }, 'job finished');
      } catch (error) {
        logger.warn({ err: error, durationMs: Date.now() - startedAt }, 'job attempt failed');
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
