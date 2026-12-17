/** Every job the worker runs and every repeatable schedule. Add a new job here and to jobs-and-worker.md. */
import {
  BUILD_SEO_REPORTS,
  CHECK_EXTERNAL_URLS,
  CHECK_OPERATIONS_HEALTH,
  CLEANUP_EXPIRED_SESSIONS,
  CLEANUP_TEMP_FILES,
  CLEANUP_UPLOAD_SESSIONS,
  COMPUTE_TRENDING,
  EXPIRE_SUBMISSIONS,
  FINALISE_DAILY_STATISTICS,
  FLUSH_EVENT_BUFFER,
  MEASURE_STORAGE_USAGE,
  PUBLISH_SCHEDULED_CONTENT,
  PURGE_INACTIVE_BUILDS,
  PURGE_OLD_ANALYTICS_EVENTS,
  PURGE_OLD_INBOX_ITEMS,
  PURGE_SOFT_DELETED,
  PURGE_SUBMISSION_FILES,
  REQUEUE_STUCK_BUILDS,
  REQUEUE_STUCK_SUBMISSION_SCANS,
  ROLLUP_DAILY_STATISTICS,
} from '@zappyo/validation';

import { computeTrendingJob } from './analytics/compute-trending.job.js';
import { flushEventBufferJob } from './analytics/flush-event-buffer.job.js';
import { purgeOldAnalyticsEventsJob } from './analytics/purge-old-analytics-events.job.js';
import {
  finaliseDailyStatisticsJob,
  rollupDailyStatisticsJob,
} from './analytics/rollup-daily-statistics.job.js';
import type { JobDefinition } from './common/define-job.js';
import type { Schedule } from './common/scheduler.js';
import { sendEmailJob } from './email/send-email.job.js';
import { applyBuildHeadersJob } from './game-processing/apply-build-headers.job.js';
import { checkExternalUrlJob } from './game-processing/check-external-url.job.js';
import { deleteBuildFilesJob } from './game-processing/delete-build-files.job.js';
import { deleteGameFilesJob } from './game-processing/delete-game-files.job.js';
import { disableGameOriginJob } from './game-processing/disable-game-origin.job.js';
import { processBuildJob } from './game-processing/process-build.job.js';
import { scanSubmissionFileJob } from './game-processing/scan-submission-file.job.js';
import { buildSeoReportsJob } from './maintenance/build-seo-reports.job.js';
import { checkExternalUrlsJob } from './maintenance/check-external-urls.job.js';
import { cleanupExpiredSessionsJob } from './maintenance/cleanup-expired-sessions.job.js';
import { cleanupTempFilesJob } from './maintenance/cleanup-temp-files.job.js';
import { cleanupUploadSessionsJob } from './maintenance/cleanup-upload-sessions.job.js';
import { expireSubmissionsJob } from './maintenance/expire-submissions.job.js';
import { measureStorageUsageJob } from './maintenance/measure-storage-usage.job.js';
import { publishScheduledContentJob } from './maintenance/publish-scheduled-content.job.js';
import { purgeInactiveBuildsJob } from './maintenance/purge-inactive-builds.job.js';
import { purgeOldInboxItemsJob } from './maintenance/purge-old-inbox-items.job.js';
import { purgeSoftDeletedJob } from './maintenance/purge-soft-deleted.job.js';
import { purgeSubmissionFilesJob } from './maintenance/purge-submission-files.job.js';
import { requeueStuckBuildsJob } from './maintenance/requeue-stuck-builds.job.js';
import { requeueStuckSubmissionScansJob } from './maintenance/requeue-stuck-submission-scans.job.js';
import { revalidateWebCacheJob } from './maintenance/revalidate-web-cache.job.js';
import { deleteMediaFilesJob } from './media-processing/delete-media-files.job.js';
import { processImageJob } from './media-processing/process-image.job.js';
import { checkOperationsHealthJob } from './operations/check-operations-health.job.js';

export const JOBS: readonly JobDefinition[] = [
  sendEmailJob,
  cleanupExpiredSessionsJob,
  processImageJob,
  processBuildJob,
  deleteMediaFilesJob,
  publishScheduledContentJob,
  disableGameOriginJob,
  checkExternalUrlsJob,
  checkExternalUrlJob,
  deleteBuildFilesJob,
  deleteGameFilesJob,
  applyBuildHeadersJob,
  purgeInactiveBuildsJob,
  requeueStuckBuildsJob,
  cleanupUploadSessionsJob,
  cleanupTempFilesJob,
  revalidateWebCacheJob,
  buildSeoReportsJob,
  scanSubmissionFileJob,
  expireSubmissionsJob,
  purgeSubmissionFilesJob,
  requeueStuckSubmissionScansJob,
  measureStorageUsageJob,
  purgeSoftDeletedJob,
  purgeOldInboxItemsJob,
  flushEventBufferJob,
  rollupDailyStatisticsJob,
  finaliseDailyStatisticsJob,
  computeTrendingJob,
  purgeOldAnalyticsEventsJob,
  checkOperationsHealthJob,
];

export const SCHEDULES: readonly Schedule[] = [
  { spec: CLEANUP_EXPIRED_SESSIONS, pattern: '0 3 * * *' },
  { spec: PUBLISH_SCHEDULED_CONTENT, pattern: '* * * * *' },
  { spec: CHECK_EXTERNAL_URLS, pattern: '0 5 * * *' },
  { spec: PURGE_INACTIVE_BUILDS, pattern: '30 3 * * *' },
  { spec: REQUEUE_STUCK_BUILDS, pattern: '*/5 * * * *' },
  { spec: CLEANUP_UPLOAD_SESSIONS, pattern: '15 * * * *' },
  { spec: CLEANUP_TEMP_FILES, pattern: '45 * * * *' },
  { spec: BUILD_SEO_REPORTS, pattern: '30 5 * * *' },
  { spec: EXPIRE_SUBMISSIONS, pattern: '20 * * * *' },
  { spec: PURGE_SUBMISSION_FILES, pattern: '0 4 * * *' },
  { spec: REQUEUE_STUCK_SUBMISSION_SCANS, pattern: '*/5 * * * *' },
  { spec: PURGE_SOFT_DELETED, pattern: '45 3 * * *' },
  { spec: MEASURE_STORAGE_USAGE, pattern: '15 4 * * *' },
  { spec: PURGE_OLD_INBOX_ITEMS, pattern: '45 4 * * *' },
  // Analytics (P7-BE-04 to P7-BE-06, P7-BE-12): one queue, one job at a time.
  { spec: FLUSH_EVENT_BUFFER, pattern: '* * * * *' },
  { spec: ROLLUP_DAILY_STATISTICS, pattern: '5 * * * *' },
  { spec: FINALISE_DAILY_STATISTICS, pattern: '20 0 * * *' },
  { spec: COMPUTE_TRENDING, pattern: '10,40 * * * *' },
  { spec: PURGE_OLD_ANALYTICS_EVENTS, pattern: '30 4 * * *' },
  // Operations health (P8-BE-12, BE-0041): problems go to the error tracker under fixed names.
  { spec: CHECK_OPERATIONS_HEALTH, pattern: '*/5 * * * *' },
];

/**
 * The repeatable job of this name, or `null`: the only jobs `run-job.ts` starts by hand. Their payload is
 * empty, and each is safe to run late, twice, or beside the scheduled run (section 5 of jobs-and-worker.md).
 */
export function repeatableJobNamed(name: string): JobDefinition | null {
  if (!SCHEDULES.some((schedule) => schedule.spec.name === name)) {
    return null;
  }
  return JOBS.find((job) => job.spec.name === name) ?? null;
}
