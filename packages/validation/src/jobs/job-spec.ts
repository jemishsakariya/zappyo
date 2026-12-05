/**
 * What the API and the worker share about jobs (kyp/backend/jobs-and-worker.md): queue names, the shape of
 * a stored job, and one `JobSpec` per job with its payload schema and retry settings. The worker runs the
 * job; the API adds it with a typed producer. Neither imports the other.
 */
import { z } from 'zod';

export const QUEUE_NAMES = [
  'game-processing',
  'media-processing',
  'email',
  'analytics',
  'maintenance',
] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

export interface JobBackoff {
  type: 'exponential' | 'fixed';
  /** The first wait; exponential backoff doubles it on each retry. */
  delayMs: number;
}

export interface JobSpec<Payload extends z.ZodType = z.ZodType> {
  name: string;
  queue: QueueName;
  /** Ids only: the job loads fresh data itself. */
  payload: Payload;
  attempts: number;
  backoff: JobBackoff;
  timeoutMs: number;
  /** A stable id from the payload, so the same work cannot be queued twice. Left out: every add is kept. */
  jobId?: (payload: z.infer<Payload>) => string;
}

/** Keeps the payload type of a spec for its producer and its handler. */
export function defineJobSpec<Payload extends z.ZodType>(spec: JobSpec<Payload>): JobSpec<Payload> {
  return spec;
}

/**
 * `stableJobId('send-email', 'submission-approved:42')` → `send-email.submission-approved.42`. BullMQ
 * refuses `:` in custom ids (it uses `:` in its own keys), so `.` separates the parts.
 */
export function stableJobId(name: string, ...parts: string[]): string {
  return [name, ...parts].join('.').replaceAll(':', '.');
}

/** What is stored in the queue: the payload and the id of the request that added the job. */
export const JobEnvelopeSchema = z.object({
  payload: z.unknown(),
  requestId: z.string().nullable(),
});

export type JobEnvelope = z.infer<typeof JobEnvelopeSchema>;

/** Completed jobs: kept 24 hours or the last 1,000. Failed jobs: kept 14 days. */
export const JOB_RETENTION = {
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 14 * 24 * 60 * 60 },
} as const;

const ENVIRONMENT_SHORT_NAMES = { development: 'dev', test: 'test', production: 'prod' } as const;

/**
 * BullMQ's key prefix: `zappyo:{env}[:{scope}]:bull`, next to the API's own Redis keys. Tests pass a scope
 * so files never share queues.
 */
export function queuePrefixOf(
  environment: keyof typeof ENVIRONMENT_SHORT_NAMES,
  scope?: string,
): string {
  return ['zappyo', ENVIRONMENT_SHORT_NAMES[environment], scope, 'bull']
    .filter((part) => part !== undefined && part !== '')
    .join(':');
}
