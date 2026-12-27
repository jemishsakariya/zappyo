import { formatDate } from '@zappyo/utilities';
import type { AdminSubmissionListItem, SubmissionStatus } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { formatWaitingTime } from '@/lib/format';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';
import { routes } from '@/lib/routes';

/** The statuses in which a submission waits for staff: a decision, or the conversion after approval. */
const WAITING_FOR_STAFF: ReadonlySet<SubmissionStatus> = new Set(['PENDING_REVIEW', 'APPROVED']);

/** "16 Dec 2026", in the admin's own time zone. */
export function submittedText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB' }) ?? iso;
}

/**
 * How long the submission has waited for staff since its last status change ("3 days"), or `null` when
 * it does not wait for staff (the developer or the scan has the next step, or it is finished).
 */
export function waitingTextOf(
  submission: Pick<AdminSubmissionListItem, 'status' | 'updatedAt'>,
  now: number = Date.now(),
): string | null {
  return WAITING_FOR_STAFF.has(submission.status)
    ? formatWaitingTime(submission.updatedAt, now)
    : null;
}

/**
 * The submissions queue's columns (P6-AD-02). The game title opens the review screen. Every text the
 * developer wrote is shown as text.
 */
export const SUBMISSION_COLUMNS: DataTableColumn<AdminSubmissionListItem>[] = [
  {
    id: 'gameTitle',
    header: 'Game',
    card: 'title',
    sortField: 'gameTitle',
    cell: (submission) => (
      <div className="flex min-w-0 flex-col">
        <Link
          href={routes.submission(submission.id)}
          className="font-semibold break-words text-ink no-underline hover:underline"
        >
          {submission.gameTitle}
        </Link>
        {submission.duplicateOfSubmissionId === null ? null : (
          <span className="text-meta text-warning">Sent before by this developer</span>
        )}
      </div>
    ),
  },
  {
    id: 'developer',
    header: 'Developer',
    cell: (submission) => (
      <div className="flex min-w-0 flex-col">
        <span className="break-words text-ink">{submission.developer.name}</span>
        <span className="text-meta break-all text-mute">{submission.developer.email}</span>
      </div>
    ),
  },
  {
    id: 'gameType',
    header: 'Type',
    hideBelow: 'lg',
    widthClass: 'w-32',
    cell: (submission) => GAME_TYPE_LABELS[submission.gameType],
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    widthClass: 'w-44',
    cell: (submission) => <StatusBadge kind="submission" status={submission.status} />,
  },
  {
    id: 'scan',
    header: 'Scan',
    widthClass: 'w-36',
    cell: (submission) => <StatusBadge kind="scan" status={submission.scanSummary} />,
  },
  {
    id: 'createdAt',
    header: 'Submitted',
    sortField: 'createdAt',
    firstSort: 'asc',
    widthClass: 'w-32',
    hideBelow: 'table-1136',
    cell: (submission) => (
      <time dateTime={submission.createdAt}>{submittedText(submission.createdAt)}</time>
    ),
  },
  {
    id: 'waiting',
    header: 'Waiting',
    widthClass: 'w-32',
    cell: (submission) => waitingTextOf(submission) ?? <span className="text-mute">—</span>,
  },
];
