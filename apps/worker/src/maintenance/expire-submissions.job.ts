/**
 * `expire-submissions` (kyp/backend/jobs-and-worker.md, maintenance queue), hourly (P6-BE-04, decision
 * 0028 section 1). A submission waiting on its developer past `expires_at` becomes `EXPIRED`:
 *
 * - `PENDING_EMAIL_VERIFICATION` or `AWAITING_FILES`: not verified and finished within
 *   `submissions.unverifiedExpiryHours` (the API sets `expires_at` when the form is sent);
 * - `CHANGES_REQUESTED`: no new files within `submissions.changesRequestedExpiryDays` (set by the change
 *   request).
 *
 * Each move is one `UPDATE … WHERE status = <expected> AND expires_at < now` and one history row in a
 * transaction, so a developer finishing at the same moment wins or loses cleanly. `EXPIRED` is final and
 * has no preview, so the files are deleted at once; the retention job deletes any a failed run left.
 * No email is sent. Bounded batches; running it twice is harmless.
 */
import type { SubmissionStatus } from '@zappyo/validation';
import { EXPIRE_SUBMISSIONS } from '@zappyo/validation';

import { defineJob, type JobContext } from '../common/define-job.js';
import { deleteSubmissionFiles } from './submission-files.js';

const BATCH = 200;
const EXPIRING_STATUSES: SubmissionStatus[] = [
  'PENDING_EMAIL_VERIFICATION',
  'AWAITING_FILES',
  'CHANGES_REQUESTED',
];

export const expireSubmissionsJob = defineJob(EXPIRE_SUBMISSIONS, async (_payload, context) => {
  const expired = await expireSubmissions(context);
  context.logger.info({ expired: expired.length }, 'stale submissions expired');
});

/** Expires the stale submissions and deletes their files; returns their ids. */
export async function expireSubmissions(
  context: Pick<JobContext, 'database' | 'storage' | 'signal' | 'now' | 'logger'>,
): Promise<string[]> {
  const { database, signal, now, logger } = context;
  const time = now();
  const stale = await database.gameSubmission.findMany({
    where: { status: { in: EXPIRING_STATUSES }, expiresAt: { lt: time } },
    select: { id: true, status: true },
    orderBy: { expiresAt: 'asc' },
    take: BATCH,
  });
  const expired: string[] = [];
  for (const submission of stale) {
    signal.throwIfAborted();
    const moved = await database.$transaction(async (transaction) => {
      const { count } = await transaction.gameSubmission.updateMany({
        where: { id: submission.id, status: submission.status, expiresAt: { lt: time } },
        data: { status: 'EXPIRED' },
      });
      if (count === 0) {
        return false;
      }
      await transaction.submissionStatusHistory.create({
        data: {
          submissionId: submission.id,
          fromStatus: submission.status,
          toStatus: 'EXPIRED',
          reason:
            submission.status === 'CHANGES_REQUESTED'
              ? 'No new files arrived in time after the change request.'
              : 'The email address was not confirmed and the files not finished in time.',
        },
      });
      return true;
    });
    if (!moved) {
      continue;
    }
    expired.push(submission.id);
    try {
      await deleteSubmissionFiles(context, submission.id);
    } catch (error) {
      // `purge-submission-files` deletes what is left on its next run.
      logger.error(
        { err: error, submissionId: submission.id },
        'files of an expired submission were not all deleted',
      );
    }
  }
  return expired;
}
