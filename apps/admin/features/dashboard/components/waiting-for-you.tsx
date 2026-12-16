'use client';

import type { InboxCounts } from '@zappyo/validation';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { useInboxCounts } from '@/components/inbox-counts';
import { routes } from '@/lib/routes';

const SECTION_TITLE_ID = 'waiting-for-you-title';

/** One line of the card: a count the admin may see, the words for it and the list it opens. */
export type WaitingLine = { key: keyof InboxCounts; label: string; href: string; count: number };

/** The lines in the order of the sidebar, each with the default filter of its list. */
const LINES: ReadonlyArray<Omit<WaitingLine, 'count'>> = [
  { key: 'submissionsPendingReview', label: 'Submissions to review', href: routes.submissions() },
  { key: 'contactOpen', label: 'Open contact messages', href: routes.contactInbox() },
  { key: 'gameReportsOpen', label: 'Open game reports', href: routes.gameReportsInbox() },
];

/** The lines of the counts the admin may see (`null` is a list they may not open), zeros included. */
export function waitingLines(counts: InboxCounts): WaitingLine[] {
  const lines: WaitingLine[] = [];
  for (const line of LINES) {
    const count = counts[line.key];
    if (count !== null) {
      lines.push({ ...line, count });
    }
  }
  return lines;
}

function WaitingBody(): JSX.Element {
  const counts = useInboxCounts();
  if (counts.isPending) {
    return (
      <LoadingRegion label="Loading what is waiting">
        <Skeleton className="h-28 rounded-lg" />
      </LoadingRegion>
    );
  }
  if (counts.isError) {
    return (
      <LoadErrorState
        subject="what is waiting for you"
        error={counts.error}
        onRetry={() => void counts.refetch()}
      />
    );
  }
  const lines = waitingLines(counts.data);
  const total = lines.reduce((sum, line) => sum + line.count, 0);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surf p-4">
      {total === 0 ? <p className="text-body-sm text-mute">Nothing is waiting. All done.</p> : null}
      <ul className="flex flex-col divide-y divide-line">
        {lines.map((line) => (
          <li key={line.key}>
            <Link
              href={line.href}
              className="flex items-center justify-between gap-3 rounded-md py-2 text-body-sm text-ink no-underline hover:text-acc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
            >
              <span>{line.label}</span>
              <span className="flex items-center gap-1 font-semibold tabular-nums">
                {line.count}
                <ChevronRight aria-hidden="true" className="size-4 text-mute" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Waiting for you" (P6-AD-08): the submissions to review and the open contact messages and game reports,
 * as far as the admin may open each list, each linked to it. The numbers are the sidebar's.
 */
export function WaitingForYou(): JSX.Element {
  return (
    <section aria-labelledby={SECTION_TITLE_ID} className="flex flex-col gap-3">
      <h2 id={SECTION_TITLE_ID} className="text-title-small">
        Waiting for you
      </h2>
      <WaitingBody />
    </section>
  );
}
