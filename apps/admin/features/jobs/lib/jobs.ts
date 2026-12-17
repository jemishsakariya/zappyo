import {
  BuildErrorCodeSchema,
  ListSystemJobsQuerySchema,
  PaginationQuerySchema,
  QUEUE_NAMES,
  QueueNameSchema,
  SYSTEM_JOB_STATES,
  type BuildErrorCode,
  type FailedBuild,
  type QueueName,
  type SystemJob,
} from '@zappyo/validation';
import type { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';
import { JOB_STATE_LOOKS } from '@/components/status-badge';
import { canRetry, FAILURE_ADVICE } from '@/features/game-builds';

/*
 * The jobs screens' URL and words (P7-AD-09). The jobs list's queue and state filters live in the URL, so a
 * link opens the same jobs. A job is shown only by the fields the API returns: never a payload.
 */

const listFields = ListSystemJobsQuerySchema.shape;

/** Page, queue and state of the jobs list. */
export const JobsUrlSchema = PaginationQuerySchema.extend({
  queue: listFields.queue,
  state: listFields.state,
});
export type JobsUrl = z.output<typeof JobsUrlSchema>;

/** Each queue's name for people, with what it does. */
export const QUEUE_TEXT: Record<QueueName, { label: string; description: string }> = {
  'game-processing': {
    label: 'Game processing',
    description: 'Scans, checks and publishes uploaded game builds.',
  },
  'media-processing': {
    label: 'Media processing',
    description: 'Makes the sizes of uploaded images.',
  },
  email: { label: 'Email', description: 'Sends the panel’s and the website’s emails.' },
  analytics: { label: 'Analytics', description: 'Adds up the day’s visits and plays.' },
  maintenance: {
    label: 'Maintenance',
    description: 'Cleans old builds and files and measures storage.',
  },
};

/** A queue's name for people; a queue the panel does not know yet shows as itself. */
export function queueLabel(queue: string): string {
  const parsed = QueueNameSchema.safeParse(queue);
  return parsed.success ? QUEUE_TEXT[parsed.data].label : queue;
}

export const JOB_QUEUE_FILTER: DataTableFilter = {
  key: 'queue',
  label: 'Queue',
  options: QUEUE_NAMES.map((queue) => ({ value: queue, label: QUEUE_TEXT[queue].label })),
};

export const JOB_STATE_FILTER: DataTableFilter = {
  key: 'state',
  label: 'State',
  options: SYSTEM_JOB_STATES.map((state) => ({
    value: state,
    label: JOB_STATE_LOOKS[state].label,
  })),
};

/** "Process build" for `process-build`. */
export function jobNameLabel(name: string): string {
  const text = name.replaceAll(/[-_.]+/g, ' ').trim();
  return text === '' ? name : text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2 of 3 tries"; a job that has not run yet says so. */
export function attemptsText(job: Pick<SystemJob, 'attemptsMade' | 'maxAttempts'>): string {
  if (job.attemptsMade === 0) {
    return 'Not tried yet';
  }
  const most = Math.max(job.maxAttempts, job.attemptsMade);
  return `${String(job.attemptsMade)} of ${String(most)} ${most === 1 ? 'try' : 'tries'}`;
}

/** The failure's known code, or `null` for a code the panel does not know (or none). */
function knownCode(build: Pick<FailedBuild, 'errorCode'>): BuildErrorCode | null {
  const parsed = BuildErrorCodeSchema.safeParse(build.errorCode);
  return parsed.success ? parsed.data : null;
}

/**
 * Whether the failed list offers Retry for a build: a `FAILED` build whose failure trying again can fix
 * (the build's own rule, `canRetry`). Not a rejected build, and not a missing start file: that needs the
 * start file set first, on the build's page.
 */
export function mayRetryFromList(build: Pick<FailedBuild, 'status' | 'errorCode'>): boolean {
  const code = knownCode(build);
  if (build.errorCode !== null && code === null) {
    return false;
  }
  return canRetry(build.status, code) && code !== 'ENTRY_POINT_NOT_FOUND';
}

/** Why a build failed, in words: the advice for a known code, else the stored message. */
export function failureText(build: Pick<FailedBuild, 'errorCode' | 'errorMessage'>): string {
  const code = knownCode(build);
  if (code !== null) {
    return FAILURE_ADVICE[code];
  }
  return build.errorMessage ?? 'No reason was recorded.';
}
