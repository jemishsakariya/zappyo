import { formatDate } from '@zappyo/utilities';
import type { AdminPageSummary } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { NoindexMarker } from '@/features/seo';
import { routes } from '@/lib/routes';

import { LegalReviewMarker } from './legal-review-marker';

/** Which menus may list the page: "Header and footer", "Header", "Footer" or "None". */
export function menusText(page: Pick<AdminPageSummary, 'showInHeader' | 'showInFooter'>): string {
  if (page.showInHeader && page.showInFooter) {
    return 'Header and footer';
  }
  if (page.showInHeader) {
    return 'Header';
  }
  return page.showInFooter ? 'Footer' : 'None';
}

/** The pages table's columns: the title links to the editor, with the page's address under it. */
export function pageColumns(): DataTableColumn<AdminPageSummary>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      card: 'title',
      sortField: 'title',
      cell: (page) => (
        <div className="flex flex-col items-start">
          <Link
            href={routes.page(page.id)}
            className="font-semibold text-ink no-underline hover:underline"
          >
            {page.title}
          </Link>
          <span className="text-meta text-mute">/{page.slug}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      widthClass: 'w-48',
      cell: (page) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="content" status={page.status} />
          {page.status === 'SCHEDULED' && page.scheduledPublishAt !== null ? (
            <span className="text-meta text-mute">
              <time dateTime={page.scheduledPublishAt}>
                {formatDate(page.scheduledPublishAt, { locale: 'en-GB', timeStyle: 'short' })}
              </time>
            </span>
          ) : null}
          {page.needsLegalReview ? <LegalReviewMarker /> : null}
          {page.isIndexable ? null : <NoindexMarker />}
        </div>
      ),
    },
    {
      id: 'menus',
      header: 'In menus',
      widthClass: 'w-40',
      cell: (page) => menusText(page),
    },
    {
      id: 'updatedAt',
      header: 'Updated',
      sortField: 'updatedAt',
      firstSort: 'desc',
      widthClass: 'w-36',
      cell: (page) => (
        <time dateTime={page.updatedAt}>{formatDate(page.updatedAt, { locale: 'en-GB' })}</time>
      ),
    },
    {
      id: 'updatedBy',
      header: 'Updated by',
      hideBelow: 'lg',
      widthClass: 'w-44',
      cell: (page) => page.updatedBy?.displayName ?? '—',
    },
  ];
}

/** The bin's columns (P8-AD-11): a page in the bin cannot be opened, so its title is plain text. */
export function pageBinColumns(): DataTableColumn<AdminPageSummary>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      card: 'title',
      sortField: 'title',
      cell: (page) => (
        <div className="flex flex-col items-start">
          <span className="font-semibold text-ink">{page.title}</span>
          <span className="text-meta text-mute">/{page.slug}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status when moved',
      card: 'status',
      widthClass: 'w-40',
      cell: (page) => <StatusBadge kind="content" status={page.status} />,
    },
    {
      id: 'deletedAt',
      header: 'Moved to the bin',
      // Moving to the bin sets `updatedAt` too, so the API sorts the bin by it.
      sortField: 'updatedAt',
      firstSort: 'desc',
      widthClass: 'w-40',
      cell: (page) =>
        page.deletedAt === null ? (
          'Not in the bin'
        ) : (
          <time dateTime={page.deletedAt}>{formatDate(page.deletedAt, { locale: 'en-GB' })}</time>
        ),
    },
  ];
}
