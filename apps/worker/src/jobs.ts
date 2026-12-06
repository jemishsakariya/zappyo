/** Every job the worker runs and every repeatable schedule. Add a new job here and to jobs-and-worker.md. */
import { CLEANUP_EXPIRED_SESSIONS } from '@zappyo/validation';

import type { JobDefinition } from './common/define-job.js';
import type { Schedule } from './common/scheduler.js';
import { sendEmailJob } from './email/send-email.job.js';
import { processBuildJob } from './game-processing/process-build.job.js';
import { cleanupExpiredSessionsJob } from './maintenance/cleanup-expired-sessions.job.js';
import { deleteMediaFilesJob } from './media-processing/delete-media-files.job.js';
import { processImageJob } from './media-processing/process-image.job.js';

export const JOBS: readonly JobDefinition[] = [
  sendEmailJob,
  cleanupExpiredSessionsJob,
  processImageJob,
  processBuildJob,
  deleteMediaFilesJob,
];

export const SCHEDULES: readonly Schedule[] = [
  { spec: CLEANUP_EXPIRED_SESSIONS, pattern: '0 3 * * *' },
];
