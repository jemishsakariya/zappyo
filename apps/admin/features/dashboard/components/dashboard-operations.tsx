'use client';

import type {
  AdminDashboard,
  AuditLogListItem,
  StorageSummary,
  SystemQueue,
} from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import Link from 'next/link';
import type { JSX } from 'react';

import { countText } from '@/features/ads';
import { formatFileSize } from '@/lib/format';
import { routes } from '@/lib/routes';

import {
  barPercent,
  BUCKET_LABELS,
  partView,
  QUEUE_LABELS,
  showsAnyPart,
} from '../lib/dashboard-parts';
import { CardLink, DashboardCard, LINK_CLASS, PartUnavailable } from './dashboard-card';

const SECTION_TITLE_ID = 'dashboard-operations-title';

/** "17 Dec 2026, 09:30". */
function momentText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

type OperationsSectionProps = {
  dashboard: AdminDashboard;
  onRetry: () => void;
};

/**
 * What is happening now, whatever the range (P7-AD-02): pending submissions (`submissions.view`), the job
 * queues (`games.view`), storage (`settings.manage`) and recent activity (`audit-logs.view`). Each card shows
 * only with its permission; the section is hidden when the admin may see none.
 */
export function OperationsSection({
  dashboard,
  onRetry,
}: OperationsSectionProps): JSX.Element | null {
  if (!showsAnyPart(dashboard, ['pendingSubmissions', 'queues', 'storage', 'recentActivity'])) {
    return null;
  }
  const pending = partView(dashboard, 'pendingSubmissions');
  const queues = partView(dashboard, 'queues');
  const storage = partView(dashboard, 'storage');
  const recent = partView(dashboard, 'recentActivity');
  return (
    <section aria-labelledby={SECTION_TITLE_ID} className="flex flex-col gap-3">
      <h2 id={SECTION_TITLE_ID} className="text-title-small">
        Operations
      </h2>
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
        {pending.state === 'hidden' ? null : (
          <DashboardCard
            id="dashboard-pending-title"
            title="Pending submissions"
            description="Games from developers that wait for a review."
            footer={<CardLink href={routes.submissions()}>Open the submissions queue</CardLink>}
          >
            {pending.state === 'unavailable' ? (
              <PartUnavailable subject="the submissions count" onRetry={onRetry} />
            ) : (
              <PendingSubmissions count={pending.value} />
            )}
          </DashboardCard>
        )}
        {queues.state === 'hidden' ? null : (
          <DashboardCard
            id="dashboard-queues-title"
            title="Job queues"
            description="Work the server does in the background."
            footer={<CardLink href={routes.jobs()}>Open jobs</CardLink>}
          >
            {queues.state === 'unavailable' ? (
              <PartUnavailable subject="the job queues" onRetry={onRetry} />
            ) : (
              <QueuesTable queues={queues.value} />
            )}
          </DashboardCard>
        )}
        {storage.state === 'hidden' ? null : (
          <DashboardCard
            id="dashboard-storage-title"
            title="Storage"
            description="Space used by uploads, game files and media."
            footer={<CardLink href={routes.storage()}>Open storage</CardLink>}
          >
            {storage.state === 'unavailable' ? (
              <PartUnavailable subject="the storage usage" onRetry={onRetry} />
            ) : (
              <StorageUse storage={storage.value} />
            )}
          </DashboardCard>
        )}
        {recent.state === 'hidden' ? null : (
          <DashboardCard
            id="dashboard-recent-activity-title"
            title="Recent activity"
            description="The latest changes made by admins."
            footer={<CardLink href={routes.auditLog()}>Open the audit log</CardLink>}
          >
            {recent.state === 'unavailable' ? (
              <PartUnavailable subject="the recent activity" onRetry={onRetry} />
            ) : (
              <RecentActivity entries={recent.value} />
            )}
          </DashboardCard>
        )}
      </div>
    </section>
  );
}

function PendingSubmissions({ count }: { count: number }): JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-title-section text-ink tabular-nums" data-testid="pending-submissions">
        {countText(count)}
      </p>
      <p className="text-body-sm text-mute">
        {count === 0 ? 'Nothing to review. All done.' : 'Waiting for a review.'}
      </p>
    </div>
  );
}

function QueuesTable({ queues }: { queues: SystemQueue[] }): JSX.Element {
  return (
    <table className="w-full text-body-sm">
      <caption className="sr-only">Jobs in each queue</caption>
      <thead>
        <tr className="text-meta text-mute">
          <th scope="col" className="py-1 text-start font-semibold">
            Queue
          </th>
          <th scope="col" className="py-1 text-end font-semibold">
            Waiting
          </th>
          <th scope="col" className="py-1 text-end font-semibold">
            Running
          </th>
          <th scope="col" className="py-1 text-end font-semibold">
            Failed
          </th>
        </tr>
      </thead>
      <tbody>
        {queues.map((queue) => (
          <tr key={queue.queue} className="border-t border-line">
            <th scope="row" className="py-1 text-start font-normal">
              <span className="flex flex-wrap items-center gap-1">
                {QUEUE_LABELS[queue.queue]}
                {queue.isPaused ? (
                  <span className="rounded-pill bg-surf2 px-2 text-meta text-ink">Paused</span>
                ) : null}
              </span>
            </th>
            <td className="py-1 text-end tabular-nums">
              {countText(queue.waiting + queue.delayed)}
            </td>
            <td className="py-1 text-end tabular-nums">{countText(queue.active)}</td>
            <td
              className={`py-1 text-end tabular-nums ${queue.failed > 0 ? 'font-semibold text-danger' : ''}`}
            >
              {countText(queue.failed)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StorageUse({ storage }: { storage: StorageSummary }): JSX.Element {
  if (storage.status === 'NEVER_MEASURED') {
    return (
      <p className="text-body-sm text-mute">
        Not measured yet. Storage is measured once a night, and the numbers show here after the
        first measurement.
      </p>
    );
  }
  const largest = Math.max(0, ...storage.buckets.map((bucket) => bucket.bytes));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-title-section text-ink tabular-nums">
        {formatFileSize(storage.totalBytes)}
      </p>
      <p className="text-body-sm text-mute">Measured {momentText(storage.measuredAt)}.</p>
      <dl className="flex flex-col gap-1.5">
        {storage.buckets.map((bucket) => (
          <div key={bucket.bucket} className="flex flex-col gap-0.5">
            <div className="flex justify-between gap-2 text-body-sm">
              <dt className="text-ink">{BUCKET_LABELS[bucket.bucket]}</dt>
              <dd className="text-ink tabular-nums">{formatFileSize(bucket.bytes)}</dd>
            </div>
            <span aria-hidden="true" className="h-1.5 rounded-pill bg-surf2">
              <span
                className="block h-1.5 rounded-pill bg-acc"
                style={{ width: `${String(barPercent(bucket.bytes, largest))}%` }}
              />
            </span>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RecentActivity({ entries }: { entries: AuditLogListItem[] }): JSX.Element {
  if (entries.length === 0) {
    return <p className="text-body-sm text-mute">Nothing has been recorded yet.</p>;
  }
  return (
    <ul className="flex flex-col">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link
            href={routes.auditLog(entry.id)}
            className={`flex flex-col px-2 py-1.5 hover:bg-surf2 ${LINK_CLASS}`}
          >
            <span className="text-body-sm text-ink">{entry.summary}</span>
            <span className="text-meta text-mute">
              {entry.admin?.displayName ?? 'System'} · {momentText(entry.createdAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
