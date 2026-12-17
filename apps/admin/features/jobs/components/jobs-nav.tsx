import Link from 'next/link';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { routes } from '@/lib/routes';

const VIEWS = [
  { view: 'jobs', label: 'Jobs', href: routes.jobs() },
  { view: 'failed-uploads', label: 'Failed uploads', href: routes.failedUploads() },
] as const;

/** The two views of `/system/jobs`: every job, and the builds that failed. */
export function JobsNav({ current }: { current: (typeof VIEWS)[number]['view'] }): JSX.Element {
  return (
    <nav aria-label="Jobs views" className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-1">
        {VIEWS.map(({ view, label, href }) => {
          const isCurrent = view === current;
          return (
            <li key={view}>
              <Link
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'inline-flex h-10 items-center border-b-2 px-3 text-body-sm font-medium',
                  isCurrent
                    ? 'border-acc text-ink'
                    : 'border-transparent text-mute hover:border-line hover:text-ink',
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
