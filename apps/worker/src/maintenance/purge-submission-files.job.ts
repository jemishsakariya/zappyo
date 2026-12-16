/**
 * `purge-submission-files` (kyp/backend/jobs-and-worker.md, maintenance queue), daily (P6-BE-16). Deletes
 * the stored files of:
 *
 * - `REJECTED` submissions rejected more than `submissions.rejectedRetentionDays` ago;
 * - `EXPIRED` submissions whose files are still there (the expiry job deletes them at once; this catches
 *   a run that failed half way).
 *
 * The submission, its file rows, reviews and history stay as the minimal record; each file gets
 * `files_deleted_at`. Converted submissions are never selected, so a converted game's build is never
 * touched. Bounded batches; running it twice is harmless.
 */
import { PURGE_SUBMISSION_FILES } from '@zappyo/validation';

import { defineJob, type JobContext } from '../common/define-job.js';
import { readSubmissionsSettings } from '../common/submissions-settings.js';
import { deleteSubmissionFiles } from './submission-files.js';

const BATCH = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export const purgeSubmissionFilesJob = defineJob(
  PURGE_SUBMISSION_FILES,
  async (_payload, context) => {
    const purged = await purgeSubmissionFiles(context);
    context.logger.info({ purged: purged.length }, 'old submission files deleted');
  },
);

/** Deletes the files past retention; returns the submissions whose files were deleted. */
export async function purgeSubmissionFiles(
  context: Pick<JobContext, 'database' | 'storage' | 'signal' | 'now'>,
): Promise<string[]> {
  const { database, signal, now } = context;
  const settings = await readSubmissionsSettings(database);
  const cutoff = new Date(now().getTime() - settings.rejectedRetentionDays * DAY_MS);
  const hasFiles = {
    OR: [{ files: { some: { filesDeletedAt: null } } }, { uploadSessions: { some: {} } }],
  };
  const due = await database.gameSubmission.findMany({
    where: {
      OR: [
        {
          status: 'REJECTED',
          statusHistory: { some: { toStatus: 'REJECTED', createdAt: { lt: cutoff } } },
          ...hasFiles,
        },
        { status: 'EXPIRED', ...hasFiles },
      ],
    },
    select: { id: true },
    orderBy: { updatedAt: 'asc' },
    take: BATCH,
  });
  const purged: string[] = [];
  for (const submission of due) {
    signal.throwIfAborted();
    await deleteSubmissionFiles(context, submission.id);
    await database.uploadSession.deleteMany({
      where: { submissionId: submission.id, status: { not: 'OPEN' } },
    });
    purged.push(submission.id);
  }
  return purged;
}
