'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { JSX } from 'react';

import { CountBadge, badgeCount, useInboxCounts, waitingText } from '@/components/inbox-counts';
import { useAdminSession } from '@/components/providers/session-provider';
import { NAVIGATION, activeItem, visibleNavigation } from '@/lib/navigation';

type SidebarNavProps = {
  /** Called after a link is followed: the overlay closes. */
  readonly onNavigate?: (() => void) | undefined;
};

/**
 * The sidebar's groups and items, filtered by the admin's permissions. In the 64px icon column only the
 * icons show, each in the middle of a 40px square: the label stays for screen readers and appears as the
 * tooltip (`title`), and a thin line stands in for each group title. The narrow column is found with a
 * container query on the sidebar, so the same markup serves the open sidebar, the icon column and the overlay. An item with work waiting (P6-AD-08)
 * shows its count: after the label, or on the icon in the narrow column; none at zero.
 */
export function SidebarNav({ onNavigate }: SidebarNavProps): JSX.Element {
  const pathname = usePathname();
  const groups = visibleNavigation(NAVIGATION, useAdminSession().permissions);
  const current = activeItem(groups, pathname);
  const counts = useInboxCounts().data;

  return (
    <nav aria-label="Main" className="flex flex-col gap-4 @max-[120px]/sidebar:gap-3">
      {groups.map((group) => (
        <div
          key={group.title ?? 'top'}
          className="flex flex-col gap-0.5 @max-[120px]/sidebar:not-first:border-t @max-[120px]/sidebar:not-first:border-line @max-[120px]/sidebar:not-first:pt-3"
        >
          {group.title === null ? null : (
            <p className="px-2.5 pb-1 label-mono-xs text-mute @max-[120px]/sidebar:sr-only">
              {group.title}
            </p>
          )}
          <ul className="flex flex-col gap-0.5 @max-[120px]/sidebar:items-center @max-[120px]/sidebar:gap-1">
            {group.items.map((item) => {
              const active = item.href === current?.href;
              const Icon = item.icon;
              const count = item.count === undefined ? null : badgeCount(counts, item.count);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={count === null ? item.label : `${item.label} (${waitingText(count)})`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate?.()}
                    className="relative flex h-9 items-center gap-3 overflow-hidden rounded-md px-3 text-body-sm whitespace-nowrap text-ink no-underline hover:bg-surf2 aria-[current=page]:bg-surf2 aria-[current=page]:font-bold @max-[120px]/sidebar:size-10 @max-[120px]/sidebar:justify-center @max-[120px]/sidebar:px-0 aria-[current=page]:[&>svg]:text-acc"
                  >
                    <Icon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-mute @max-[120px]/sidebar:size-4.5"
                    />
                    <span className="@max-[120px]/sidebar:sr-only">{item.label}</span>
                    {count === null ? null : (
                      <CountBadge
                        count={count}
                        className="ml-auto @max-[120px]/sidebar:absolute @max-[120px]/sidebar:top-0.5 @max-[120px]/sidebar:right-0.5 @max-[120px]/sidebar:h-4 @max-[120px]/sidebar:min-w-4 @max-[120px]/sidebar:px-1"
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
