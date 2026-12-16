import { formatDate } from '@zappyo/utilities';
import type { AdminCollectionSummary } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { NoindexMarker } from '@/features/seo';
import { routes } from '@/lib/routes';

/** "1 game", "12 games". */
export function gamesText(count: number): string {
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

/** The collections table's columns: the title links to the form, with the address under it. */
export function collectionColumns(): DataTableColumn<AdminCollectionSummary>[] {
  return [
    {
      id: 'title',
      header: 'Title',
      card: 'title',
      sortField: 'title',
      cell: (collection) => (
        <div className="flex flex-col items-start">
          <Link
            href={routes.collection(collection.id)}
            className="font-semibold text-ink no-underline hover:underline"
          >
            {collection.title}
          </Link>
          <span className="text-meta text-mute">/collection/{collection.slug}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Visibility',
      card: 'status',
      widthClass: 'w-32',
      cell: (collection) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="content" status={collection.status} />
          {collection.isIndexable ? null : <NoindexMarker />}
        </div>
      ),
    },
    {
      id: 'gamesCount',
      header: 'Games',
      align: 'end',
      widthClass: 'w-32',
      cell: (collection) => gamesText(collection.gamesCount),
    },
    {
      id: 'updatedAt',
      header: 'Updated',
      sortField: 'updatedAt',
      firstSort: 'desc',
      hideBelow: 'lg',
      widthClass: 'w-40',
      cell: (collection) => (
        <time dateTime={collection.updatedAt}>
          {formatDate(collection.updatedAt, { locale: 'en-GB' })}
        </time>
      ),
    },
  ];
}
