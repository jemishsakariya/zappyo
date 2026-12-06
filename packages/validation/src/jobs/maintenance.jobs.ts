/** Jobs of the `maintenance` queue (kyp/backend/jobs-and-worker.md section 4). */
import { z } from 'zod';

import { defineJobSpec } from './job-spec.js';

const MINUTE_MS = 60_000;

/** Deletes sessions and sign-in tokens that ended or expired more than 30 days ago. Daily, 03:00 UTC. */
export const CLEANUP_EXPIRED_SESSIONS = defineJobSpec({
  name: 'cleanup-expired-sessions',
  queue: 'maintenance',
  payload: z.object({}),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 5 * MINUTE_MS,
});

/** Repeatable maintenance jobs of Phase 2. Each runs with an empty payload. */
function maintenanceJob(name: string, timeoutMinutes: number) {
  return defineJobSpec({
    name,
    queue: 'maintenance',
    payload: z.strictObject({}),
    attempts: 3,
    backoff: { type: 'exponential', delayMs: MINUTE_MS },
    timeoutMs: timeoutMinutes * MINUTE_MS,
  });
}

/** Publishes games whose `scheduled_publish_at` has passed, with the same rules as a manual publish. */
export const PUBLISH_SCHEDULED_CONTENT = maintenanceJob('publish-scheduled-content', 5);
/** Aborts expired upload sessions and deletes their parts and old quarantine files. */
export const CLEANUP_UPLOAD_SESSIONS = maintenanceJob('cleanup-upload-sessions', 15);
/** Queues `delete-build-files` for inactive builds beyond the retention count. */
export const PURGE_INACTIVE_BUILDS = maintenanceJob('purge-inactive-builds', 15);
/** Queues `check-external-url` for each published external game. */
export const CHECK_EXTERNAL_URLS = maintenanceJob('check-external-urls', 5);
/** Queues `process-build` again for builds left `QUEUED` because their job could not be added. */
export const REQUEUE_STUCK_BUILDS = maintenanceJob('requeue-stuck-builds', 5);
/** Removes worker temp folders left behind by crashes. */
export const CLEANUP_TEMP_FILES = maintenanceJob('cleanup-temp-files', 15);
