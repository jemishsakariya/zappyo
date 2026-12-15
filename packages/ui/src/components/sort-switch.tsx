import type { JSX } from 'react';

import { cn } from '../lib/cn.js';
import type { LinkComponent } from '../lib/link.js';

export type SortOption = {
  /** The value of the `sort` query parameter. */
  value: string;
  label: string;
  /** The URL of the list with this sort (and page 1). */
  href: string;
};

export type SortSwitchProps = {
  options: readonly SortOption[];
  /** The value of the sort in use. */
  currentValue: string;
  linkComponent?: LinkComponent;
  className?: string;
};

/** The pill of sort links on a list page (Popular, Newest, Top rated). Each option is a real link. */
export function SortSwitch({
  options,
  currentValue,
  linkComponent: Link = 'a',
  className,
}: SortSwitchProps): JSX.Element {
  return (
    <nav aria-label="Sort games" className={cn('inline-flex', className)}>
      <ul className="flex gap-1 rounded-pill bg-surf p-1">
        {options.map((option) => {
          const isCurrent = option.value === currentValue;
          return (
            <li key={option.value}>
              <Link
                href={option.href}
                aria-current={isCurrent ? 'true' : undefined}
                className={cn(
                  'relative inline-flex h-8.5 touch-target items-center rounded-pill px-3.5 text-meta font-semibold no-underline transition-colors',
                  isCurrent ? 'bg-ink text-bg' : 'text-ink hover:bg-surf2',
                )}
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
