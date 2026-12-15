import type { JSX } from 'react';

import { cn } from '../lib/cn.js';
import type { LinkComponent } from '../lib/link.js';
import { paginationItems } from './pagination-items.js';

export type PaginationProps = {
  currentPage: number;
  totalPages: number;
  /** The real URL of a page (FE-0007): every button is a link a crawler can follow. */
  hrefForPage: (page: number) => string;
  /** The name screen readers give this navigation. Needs to differ if a page has two. */
  label?: string;
  linkComponent?: LinkComponent;
  className?: string;
};

const BUTTON =
  'relative inline-flex h-10 min-w-10 touch-target items-center justify-center rounded-md px-3 text-body-sm font-semibold no-underline transition-colors';

/** Page links under a list: "← Previous", page numbers, "Next →". Draws nothing for a single page. */
export function Pagination({
  currentPage,
  totalPages,
  hrefForPage,
  label = 'Pagination',
  linkComponent: Link = 'a',
  className,
}: PaginationProps): JSX.Element | null {
  const items = paginationItems(currentPage, totalPages);
  if (items.length === 0) {
    return null;
  }
  const hasPrevious = currentPage > 1;
  const hasNext = currentPage < totalPages;

  return (
    <nav aria-label={label} className={cn('flex justify-center', className)}>
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        {hasPrevious ? (
          <li>
            <Link
              href={hrefForPage(currentPage - 1)}
              rel="prev"
              className={cn(BUTTON, 'bg-surf px-4 text-ink')}
            >
              ← Previous
            </Link>
          </li>
        ) : null}
        {items.map((item) =>
          item.kind === 'gap' ? (
            <li key={item.key} aria-hidden="true" className="px-1 text-mute">
              …
            </li>
          ) : (
            <li key={item.page}>
              {item.page === currentPage ? (
                <Link
                  href={hrefForPage(item.page)}
                  aria-current="page"
                  className={cn(BUTTON, 'bg-ink font-bold text-bg')}
                >
                  {item.page}
                </Link>
              ) : (
                <Link
                  href={hrefForPage(item.page)}
                  aria-label={`Page ${item.page}`}
                  className={cn(BUTTON, 'bg-surf text-ink hover:bg-surf2')}
                >
                  {item.page}
                </Link>
              )}
            </li>
          ),
        )}
        {hasNext ? (
          <li>
            <Link
              href={hrefForPage(currentPage + 1)}
              rel="next"
              className={cn(BUTTON, 'bg-surf px-4 text-ink')}
            >
              Next →
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
