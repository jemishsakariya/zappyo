'use client';

import type { SystemQueue } from '@zappyo/validation';
import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';

import { useQueues } from '../api/jobs.queries';
import { QUEUE_TEXT } from '../lib/jobs';

import { jobTimeText } from './job-time';

type CountKey = 'waiting' | 'active' | 'delayed' | 'failed' | 'completed';

const COUNTS: ReadonlyArray<{ key: CountKey; label: string }> = [
  { key: 'waiting', label: 'Waiting' },
  { key: 'active', label: 'Running' },
  { key: 'delayed', label: 'Delayed' },
  { key: 'failed', label: 'Failed' },
  { key: 'completed', label: 'Completed' },
];

function QueueCard({ queue }: { queue: SystemQueue }): JSX.Element {
  const text = QUEUE_TEXT[queue.queue];
  const headingId = `queue-${queue.queue}`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-title-small">
          {text.label}
        </h2>
        {queue.isPaused ? (
          <span className="rounded-pill bg-surf2 px-2.5 text-meta font-semibold text-warning">
            Paused
          </span>
        ) : null}
      </div>
      <p className="text-body-sm text-mute">{text.description}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-body-sm">
        {COUNTS.map(({ key, label }) => {
          const count = queue[key];
          return (
            <div key={key} className="contents">
              <dt className="text-mute">{label}</dt>
              <dd
                className={
                  key === 'failed' && count > 0
                    ? 'text-end font-semibold text-danger'
                    : 'text-end text-ink'
                }
              >
                {count.toLocaleString('en')}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/**
 * A card per queue (P7-AD-09): how many jobs wait, run, are delayed, failed (kept 14 days) and completed
 * (kept 24 hours). Read again every 15 seconds while the page is open.
 */
export function QueueCards(): JSX.Element {
  const query = useQueues();
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the queues">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-48" />
          ))}
        </div>
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="the queues"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const { queues, checkedAt } = query.data;
  if (queues.length === 0) {
    return <p className="text-body-sm text-mute">No queues are set up.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {queues.map((queue) => (
          <QueueCard key={queue.queue} queue={queue} />
        ))}
      </div>
      <p className="text-meta text-mute">
        Counted <time dateTime={checkedAt}>{jobTimeText(checkedAt)}</time>. Completed jobs are kept
        for a day and failed jobs for 14 days.
      </p>
    </div>
  );
}
