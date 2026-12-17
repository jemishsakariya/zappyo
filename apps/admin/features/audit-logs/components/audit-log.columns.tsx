import { formatDate } from '@zappyo/utilities';
import type { AuditLogListItem } from '@zappyo/validation';

import type { DataTableColumn } from '@/components/data-table';

import { actionLabel, entityTypeLabel } from '../lib/audit-log';

/** "16 Dec 2026, 14:05:09", in the admin's own time zone. */
export function auditTimeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'medium' }) ?? iso;
}

/** Who acted: the admin's name, or "System" for the system or an unknown email. */
export function actorName(entry: Pick<AuditLogListItem, 'admin'>): string {
  return entry.admin?.displayName ?? 'System';
}

type AuditColumnActions = {
  /** Opens the entry's drawer. */
  onOpen: (auditLogId: string) => void;
  /** Shows only this admin's entries. */
  onAdmin: (adminUserId: string) => void;
};

/**
 * The audit log's columns (P7-AD-06): the summary opens the entry; an admin's name narrows the log to that
 * admin. The list is newest first and is not sorted by column (the API has one order).
 */
export function auditLogColumns({
  onOpen,
  onAdmin,
}: AuditColumnActions): DataTableColumn<AuditLogListItem>[] {
  return [
    {
      id: 'summary',
      header: 'Summary',
      card: 'title',
      cell: (entry) => (
        <button
          type="button"
          onClick={() => {
            onOpen(entry.id);
          }}
          className="cursor-pointer text-start font-semibold break-words text-ink hover:underline"
        >
          {entry.summary}
        </button>
      ),
    },
    {
      id: 'createdAt',
      header: 'When',
      widthClass: 'w-48',
      cell: (entry) => <time dateTime={entry.createdAt}>{auditTimeText(entry.createdAt)}</time>,
    },
    {
      id: 'admin',
      header: 'Admin',
      cell: (entry) => {
        const admin = entry.admin;
        if (admin === null) {
          return <span className="text-mute">System</span>;
        }
        return (
          <div className="flex min-w-0 flex-col">
            <button
              type="button"
              aria-label={`Only actions by ${admin.displayName}`}
              onClick={() => {
                onAdmin(admin.id);
              }}
              className="cursor-pointer text-start break-words text-ink hover:underline"
            >
              {admin.displayName}
            </button>
            <span className="text-meta break-all text-mute">{admin.email}</span>
          </div>
        );
      },
    },
    {
      id: 'action',
      header: 'Action',
      cell: (entry) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-ink">{actionLabel(entry.action)}</span>
          <code className="text-meta break-all text-mute">{entry.action}</code>
        </div>
      ),
    },
    {
      id: 'entity',
      header: 'Entity',
      hideBelow: 'lg',
      cell: (entry) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-ink">{entityTypeLabel(entry.entityType)}</span>
          {entry.entityId === null ? null : (
            <code className="text-meta break-all text-mute">{entry.entityId}</code>
          )}
        </div>
      ),
    },
  ];
}
