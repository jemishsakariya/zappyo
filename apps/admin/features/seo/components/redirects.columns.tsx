import { formatDate } from '@zappyo/utilities';
import type { AdminRedirect } from '@zappyo/validation';

import type { DataTableColumn } from '@/components/data-table';

import { statusCodeLabel } from '../lib/redirect-form';

/** "1 visit", "12 visits". */
export function hitsText(count: number): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'visit' : 'visits'}`;
}

/** "Automatic" or "Manual". */
export function sourceLabel(source: AdminRedirect['source']): string {
  return source === 'automatic' ? 'Automatic' : 'Manual';
}

/**
 * The redirects table's columns. The old path opens the edit dialog (`onEdit` gets the button, for focus
 * to go back to).
 */
export function redirectColumns(
  onEdit: (redirect: AdminRedirect, opener: HTMLElement) => void,
): DataTableColumn<AdminRedirect>[] {
  return [
    {
      id: 'fromPath',
      header: 'Old path',
      card: 'title',
      cell: (redirect) => (
        <button
          type="button"
          className="text-start font-semibold break-all text-ink hover:underline"
          onClick={(event) => {
            onEdit(redirect, event.currentTarget);
          }}
        >
          {redirect.fromPath}
        </button>
      ),
    },
    {
      id: 'toPath',
      header: 'New path',
      cell: (redirect) => <span className="break-all">{redirect.toPath}</span>,
    },
    {
      id: 'statusCode',
      header: 'Kind',
      widthClass: 'w-40',
      cell: (redirect) => statusCodeLabel(redirect.statusCode),
    },
    {
      id: 'hitCount',
      header: 'Used',
      align: 'end',
      widthClass: 'w-32',
      cell: (redirect) => hitsText(redirect.hitCount),
    },
    {
      id: 'source',
      header: 'Made',
      widthClass: 'w-32',
      cell: (redirect) => sourceLabel(redirect.source),
    },
    {
      id: 'createdAt',
      header: 'Added',
      hideBelow: 'lg',
      widthClass: 'w-40',
      cell: (redirect) => (
        <time dateTime={redirect.createdAt}>
          {formatDate(redirect.createdAt, { locale: 'en-GB' })}
        </time>
      ),
    },
  ];
}
