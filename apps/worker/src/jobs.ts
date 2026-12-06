/** Every job the worker runs and every repeatable schedule. Add a new job here and to jobs-and-worker.md. */
import {
  CHECK_EXTERNAL_URLS,
  CLEANUP_EXPIRED_SESSIONS,
  PUBLISH_SCHEDULED_CONTENT,
} from '@zappyo/validation';

import type { JobDefinition } from './common/define-job.js';
import type { Schedule } from './common/scheduler.js';
import { sendEmailJob } from './email/send-email.job.js';
import { checkExternalUrlJob } from './game-processing/check-external-url.job.js';
import { disableGameOriginJob } from './game-processing/disable-game-origin.job.js';
import { processBuildJob } from './game-processing/process-build.job.js';
import { checkExternalUrlsJob } from './maintenance/check-external-urls.job.js';
import { cleanupExpiredSessionsJob } from './maintenance/cleanup-expired-sessions.job.js';
import { publishScheduledContentJob } from './maintenance/publish-scheduled-content.job.js';
import { deleteMediaFilesJob } from './media-processing/delete-media-files.job.js';
import { processImageJob } from './media-processing/process-image.job.js';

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
];

export const SCHEDULES: readonly Schedule[] = [
  { spec: CLEANUP_EXPIRED_SESSIONS, pattern: '0 3 * * *' },
  { spec: PUBLISH_SCHEDULED_CONTENT, pattern: '* * * * *' },
  { spec: CHECK_EXTERNAL_URLS, pattern: '0 5 * * *' },
];
