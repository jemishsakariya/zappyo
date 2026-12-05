/**
 * Registers the repeatable jobs (kyp/backend/jobs-and-worker.md section 5). Registering uses the job's
 * name as the scheduler id, so starting two workers, or restarting one, never creates a second schedule.
 */
import { JOB_RETENTION, QUEUE_NAMES, type JobEnvelope, type JobSpec } from '@zappyo/validation';
import { Queue } from 'bullmq';
import type { Logger } from 'pino';

export interface Schedule {
  spec: JobSpec;
  /** Cron pattern in UTC, for example `0 3 * * *`. */
  pattern: string;
}

export async function registerSchedules({
  redisUrl,
  prefix,
  schedules,
  logger,
}: {
  redisUrl: string;
  prefix: string;
  schedules: readonly Schedule[];
  logger: Logger;
}): Promise<void> {
  const queues = new Map(
    QUEUE_NAMES.map((name) => [name, new Queue(name, { connection: { url: redisUrl }, prefix })]),
  );
  try {
    for (const { spec, pattern } of schedules) {
      const queue = queues.get(spec.queue);
      const data: JobEnvelope = { payload: {}, requestId: null };
      await queue?.upsertJobScheduler(
        spec.name,
        { pattern, tz: 'UTC' },
        {
          name: spec.name,
          data,
          opts: {
            attempts: spec.attempts,
            backoff: { type: spec.backoff.type, delay: spec.backoff.delayMs },
            ...JOB_RETENTION,
          },
        },
      );
      logger.info({ jobName: spec.name, pattern }, 'schedule registered');
    }
  } finally {
    await Promise.all([...queues.values()].map((queue) => queue.close()));
  }
}
