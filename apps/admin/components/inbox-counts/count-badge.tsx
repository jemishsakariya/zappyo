import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

/** Above this the badge says "99+", so it keeps its size. */
const MOST_SHOWN = 99;

/** "3 waiting": what a screen reader hears after the item's name. */
export function waitingText(count: number): string {
  return `${String(count)} waiting`;
}

/**
 * The small count after a sidebar item (P6-AD-08): what waits there. The number is for the eye; screen
 * readers hear the name, then "(3 waiting)".
 */
export function CountBadge({
  count,
  className,
}: {
  count: number;
  className?: string | undefined;
}): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-pill bg-acc-fill px-1.5 text-meta font-bold text-white tabular-nums',
        className,
      )}
    >
      <span aria-hidden="true">{count > MOST_SHOWN ? `${String(MOST_SHOWN)}+` : count}</span>
      <span className="sr-only">{` (${waitingText(count)})`}</span>
    </span>
  );
}
