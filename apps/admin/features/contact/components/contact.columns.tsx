import { formatDate } from '@zappyo/utilities';
import type { AdminContactSubmissionListItem } from '@zappyo/validation';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';

/** "16 Dec 2026, 14:05", in the admin's own time zone. */
export function receivedText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/**
 * The contact inbox's columns (P6-AD-06). The subject opens the message's drawer: `onOpen` puts its id in
 * the URL. Every text a visitor wrote is shown as text.
 */
export function contactColumns(
  onOpen: (contactSubmissionId: string) => void,
): DataTableColumn<AdminContactSubmissionListItem>[] {
  return [
    {
      id: 'subject',
      header: 'Subject',
      card: 'title',
      cell: (message) => (
        <button
          type="button"
          onClick={() => {
            onOpen(message.id);
          }}
          className="cursor-pointer text-start font-semibold break-words text-ink hover:underline"
        >
          {message.subject}
        </button>
      ),
    },
    {
      id: 'from',
      header: 'From',
      cell: (message) => (
        <div className="flex min-w-0 flex-col">
          <span className="break-words text-ink">{message.name}</span>
          <span className="text-meta break-all text-mute">{message.email}</span>
        </div>
      ),
    },
    {
      id: 'inquiryType',
      header: 'Inquiry type',
      hideBelow: 'lg',
      widthClass: 'w-44',
      cell: (message) => message.inquiryTypeLabel,
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      widthClass: 'w-36',
      cell: (message) => <StatusBadge kind="inbox" status={message.status} />,
    },
    {
      id: 'priority',
      header: 'Priority',
      sortField: 'priority',
      firstSort: 'desc',
      widthClass: 'w-28',
      cell: (message) => <StatusBadge kind="priority" status={message.priority} />,
    },
    {
      id: 'createdAt',
      header: 'Received',
      sortField: 'createdAt',
      firstSort: 'desc',
      widthClass: 'w-44',
      cell: (message) => (
        <time dateTime={message.createdAt}>{receivedText(message.createdAt)}</time>
      ),
    },
  ];
}
