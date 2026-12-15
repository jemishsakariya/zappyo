import type { JSX } from 'react';

import { cn } from '../lib/cn.js';
import type { LinkComponent } from '../lib/link.js';

export type BreadcrumbItem = {
  label: string;
  /** Leave out for the current page, which is shown as plain text. */
  href?: string;
};

export type BreadcrumbProps = {
  /** From the home page to the current page. The last item is the current page. */
  items: readonly BreadcrumbItem[];
  linkComponent?: LinkComponent;
  className?: string;
};

/** The trail of links above a page title, with "/" between items. */
export function Breadcrumb({
  items,
  linkComponent: Link = 'a',
  className,
}: BreadcrumbProps): JSX.Element {
  const lastIndex = items.length - 1;
  return (
    <nav aria-label="Breadcrumb" className={cn('text-meta text-mute', className)}>
      <ol className="flex flex-wrap items-center gap-2">
        {items.map((item, index) => {
          const isCurrent = index === lastIndex;
          return (
            <li key={`${item.label}-${item.href ?? 'current'}`} className="flex items-center gap-2">
              {isCurrent || item.href === undefined ? (
                <span aria-current={isCurrent ? 'page' : undefined} className="text-ink">
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="relative touch-target text-acc no-underline hover:text-acc-hi hover:underline"
                >
                  {item.label}
                </Link>
              )}
              {isCurrent ? null : <span aria-hidden="true">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
