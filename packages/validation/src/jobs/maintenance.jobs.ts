/** Jobs of the `maintenance` queue (kyp/backend/jobs-and-worker.md section 4). */
import { z } from 'zod';

import { defineJobSpec } from './job-spec.js';

const MINUTE_MS = 60_000;

/**
 * Deletes the admin and player sessions that ended or expired, and the admin, player and developer tokens
 * that were used or expired, more than 30 days ago. Daily, 03:00 UTC.
 */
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

/**
 * Publishes the games, CMS pages and blog posts whose `scheduled_publish_at` has passed, with the same rules
 * as a manual publish (through the API's internal routes, P4-BE-09).
 */
export const PUBLISH_SCHEDULED_CONTENT = maintenanceJob('publish-scheduled-content', 5);
/** Aborts expired upload sessions and deletes their parts and old quarantine files. */
export const CLEANUP_UPLOAD_SESSIONS = maintenanceJob('cleanup-upload-sessions', 15);
/** Queues `delete-build-files` for inactive builds beyond the retention count. */
export const PURGE_INACTIVE_BUILDS = maintenanceJob('purge-inactive-builds', 15);
/** Queues `check-external-url` for each published external game. */
export const CHECK_EXTERNAL_URLS = maintenanceJob('check-external-urls', 5);
/**
 * Queues `process-build` again for builds left `QUEUED` for 5 minutes (their job could not be added) and
 * for builds left `SCANNING` or `PROCESSING` for 90 minutes (their job lost with Redis's data).
 */
export const REQUEUE_STUCK_BUILDS = maintenanceJob('requeue-stuck-builds', 5);
/**
 * Rebuilds the SEO reports (missing metadata, broken internal links) through the API's internal route
 * (P4-BE-05). Daily, and when an admin asks; one at a time (a fixed job id).
 */
export const BUILD_SEO_REPORTS = defineJobSpec({
  name: 'build-seo-reports',
  queue: 'maintenance',
  payload: z.strictObject({}),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 15 * MINUTE_MS,
  jobId: () => 'build-seo-reports',
});
/** Removes worker temp folders left behind by crashes. */
export const CLEANUP_TEMP_FILES = maintenanceJob('cleanup-temp-files', 15);

/**
 * The most tags one `revalidate-web-cache` job carries. A bulk action over many games combines its tags into
 * one job; the worker sends them to the website `REVALIDATE_MAX_TAGS` at a time.
 */
export const REVALIDATE_JOB_MAX_TAGS = 5_000;

/**
 * Refreshes website cache tags after an admin change (kyp/backend/caching.md section 7). The API adds it
 * after the commit; the worker calls the website's `POST /internal/revalidate`. Retried while the website
 * is restarting; after the last attempt the failure is logged at `error`, and the website's own time limit
 * on each cached call heals the stale page.
 */
export const REVALIDATE_WEB_CACHE = defineJobSpec({
  name: 'revalidate-web-cache',
  queue: 'maintenance',
  payload: z.strictObject({
    tags: z.array(z.string().min(1).max(256)).min(1).max(REVALIDATE_JOB_MAX_TAGS),
  }),
  attempts: 6,
  backoff: { type: 'exponential', delayMs: 2_000 },
  timeoutMs: 2 * MINUTE_MS,
});

/**
 * Moves submissions that waited too long to `EXPIRED` and deletes their files (P6-BE-04, decision 0028
 * section 1): unverified or unfinished ones after `submissions.unverifiedExpiryHours`, and those with
 * changes requested and no new files after `submissions.changesRequestedExpiryDays`. Hourly.
 */
export const EXPIRE_SUBMISSIONS = maintenanceJob('expire-submissions', 15);
/**
 * Deletes the files of rejected and expired submissions once `submissions.rejectedRetentionDays` have
 * passed, keeping the submission's record (P6-BE-16). Daily.
 */
export const PURGE_SUBMISSION_FILES = maintenanceJob('purge-submission-files', 30);
/**
 * Asks the API to queue `scan-submission-file` again for submissions left `SCANNING`, and to finish the
 * ones whose files are all scanned (P6-BE-06). Every 5 minutes.
 */
export const REQUEUE_STUCK_SUBMISSION_SCANS = maintenanceJob('requeue-stuck-submission-scans', 5);

/**
 * Measures the storage space (P7-BE-08, decision 0030 section 5): each bucket's size and object count, the
 * games whose builds take the most space, the inactive builds the retention rule will clean, and the
 * measuring worker's own temporary folder. Saves one snapshot per UTC day (a second run replaces it). Daily.
 */
export const MEASURE_STORAGE_USAGE = maintenanceJob('measure-storage-usage', 30);
/**
 * Deletes forever the games that stayed in the bin longer than the bin retention, through the API's own
 * delete-forever rules (P7-BE-12, decision BE-0012): the rows go and `delete-game-files` removes the files.
 * Daily.
 */
export const PURGE_SOFT_DELETED = maintenanceJob('purge-soft-deleted', 15);
/**
 * Deletes the contact messages and game reports that were received and closed (`RESOLVED` or `DISMISSED`)
 * more than `INBOX_RETENTION_DAYS` ago, with their history; open items are kept (P7-BE-12). Daily.
 */
export const PURGE_OLD_INBOX_ITEMS = maintenanceJob('purge-old-inbox-items', 15);
/**
 * Checks the health of the running system (P8-BE-12, decision BE-0041): queue lengths and the oldest
 * waiting job, recently failed jobs and builds, free disk space, the newest backup's age, the TLS
 * certificate's expiry and the age of ClamAV's signatures. Each problem is logged and reported to the error
 * tracker under a fixed name. Every 5 minutes; not retried, because the next run is never far away.
 */
export const CHECK_OPERATIONS_HEALTH = defineJobSpec({
  name: 'check-operations-health',
  queue: 'maintenance',
  payload: z.strictObject({}),
  attempts: 1,
  backoff: { type: 'fixed', delayMs: MINUTE_MS },
  timeoutMs: 2 * MINUTE_MS,
});
