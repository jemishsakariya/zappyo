/**
 * The submission status moves (decision 0028 section 1), shared by the API and the admin panel. Every move
 * is one conditional update plus one `submission_status_history` row; anything not listed here is
 * `INVALID_STATE_TRANSITION`.
 */
import type { SubmissionStatus } from '../common/statuses.js';

export const SUBMISSION_TRANSITIONS: {
  readonly [From in SubmissionStatus]: readonly SubmissionStatus[];
} = {
  // Email verified with files not finished; or both done; or neither in time.
  PENDING_EMAIL_VERIFICATION: ['AWAITING_FILES', 'SCANNING', 'EXPIRED'],
  // Files finished (the email is verified already); or not in time.
  AWAITING_FILES: ['SCANNING', 'EXPIRED'],
  // Every file scanned and safe; or malware or an unsafe archive (a system rejection).
  SCANNING: ['PENDING_REVIEW', 'REJECTED'],
  // The reviewer's decision.
  PENDING_REVIEW: ['CHANGES_REQUESTED', 'APPROVED', 'REJECTED'],
  // New files finished; a reviewer's rejection; or no new files in time.
  CHANGES_REQUESTED: ['SCANNING', 'REJECTED', 'EXPIRED'],
  APPROVED: ['CONVERTED_TO_DRAFT'],
  REJECTED: [],
  EXPIRED: [],
  CONVERTED_TO_DRAFT: [],
};

/** Statuses no move leaves. */
export const FINAL_SUBMISSION_STATUSES: readonly SubmissionStatus[] = [
  'REJECTED',
  'EXPIRED',
  'CONVERTED_TO_DRAFT',
];

/** Statuses in which the developer may still upload files with an upload token. */
export const SUBMISSION_UPLOAD_STATUSES: readonly SubmissionStatus[] = [
  'PENDING_EMAIL_VERIFICATION',
  'AWAITING_FILES',
  'CHANGES_REQUESTED',
];

/** Whether a submission may move from one status to the other. */
export function canMoveSubmission(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return SUBMISSION_TRANSITIONS[from].includes(to);
}

/** Whether no move leaves this status. */
export function isFinalSubmissionStatus(status: SubmissionStatus): boolean {
  return SUBMISSION_TRANSITIONS[status].length === 0;
}
