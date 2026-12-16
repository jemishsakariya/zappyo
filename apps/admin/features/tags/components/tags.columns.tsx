import { formatDate } from '@zappyo/utilities';
import type { AdminTag } from '@zappyo/validation';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { NoindexMarker } from '@/features/seo';

/** "1 game", "12 games". */
export function gamesText(count: number): string {
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

/**
 * The tags table's columns. The name opens the edit dialog (`onEdit` gets the button, for focus to go
 * back to), with the tag's address under it.
 */
export function tagColumns(
  onEdit: (tag: AdminTag, opener: HTMLElement) => void,
): DataTableColumn<AdminTag>[] {
  return [
    {
      id: 'name',
      header: 'Name',
      card: 'title',
      sortField: 'name',
      cell: (tag) => (
        <div className="flex flex-col items-start">
          <button
            type="button"
            className="text-start font-semibold text-ink hover:underline"
            onClick={(event) => {
              onEdit(tag, event.currentTarget);
            }}
          >
            {tag.name}
          </button>
          <span className="text-meta text-mute">/tag/{tag.slug}</span>
        </div>
      ),
    },
    {
      id: 'visibility',
      header: 'Website',
      card: 'status',
      widthClass: 'w-32',
      cell: (tag) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="visibility" status={tag.isVisible ? 'VISIBLE' : 'HIDDEN'} />
          {tag.isIndexable ? null : <NoindexMarker />}
        </div>
      ),
    },
    {
      id: 'gamesCount',
      header: 'Published games',
      sortField: 'gamesCount',
      firstSort: 'desc',
      align: 'end',
      widthClass: 'w-40',
      cell: (tag) => gamesText(tag.gamesCount),
    },
    {
      id: 'createdAt',
      header: 'Created',
      sortField: 'createdAt',
      firstSort: 'desc',
      hideBelow: 'lg',
      widthClass: 'w-40',
      cell: (tag) => (
        <time dateTime={tag.createdAt}>{formatDate(tag.createdAt, { locale: 'en-GB' })}</time>
      ),
    },
  ];
}
