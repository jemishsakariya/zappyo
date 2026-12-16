import {
  INBOX_PRIORITIES,
  INBOX_STATUSES,
  type InboxEvent,
  type InboxPriority,
  type InboxStatus,
  type InboxStatusFilter,
} from '@zappyo/validation';
import { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';
import type { ThreadNote } from '@/components/notes-thread';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import type { TimelineEntry } from '@/components/status-timeline';

/*
 * What the contact inbox (P6-AD-06) and the game reports inbox (P6-AD-07) share: the status filter that
 * opens on the open items, the priority filter, and how an item's events become its notes and its history
 * (decision 0028 section 2, BE-0028).
 */

/** "All statuses": the one filter value the API does not have, as no `status` means every status. */
export const ALL_STATUSES = 'ALL';

/**
 * The status in an inbox's URL: `OPEN` (new and in progress, what the sidebar counts) when the URL says
 * nothing, so the list and its badge agree; `ALL` for every status.
 */
export const InboxListStatusSchema = z
  .enum([...INBOX_STATUSES, 'OPEN', ALL_STATUSES])
  .default('OPEN');

export type InboxListStatus = z.infer<typeof InboxListStatusSchema>;

/** The `status` the list route takes: nothing for `ALL`. */
export function apiStatusOf(status: InboxListStatus): InboxStatusFilter | undefined {
  return status === ALL_STATUSES ? undefined : status;
}

/** The status filter of both inboxes: open by default, each status, or all. */
export const INBOX_STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  unsetLabel: 'Status: open',
  options: [
    ...INBOX_STATUSES.map((status) => ({ value: status, label: STATUS_LOOKS.inbox[status].label })),
    { value: ALL_STATUSES, label: 'All statuses' },
  ],
};

export const INBOX_PRIORITY_FILTER: DataTableFilter = {
  key: 'priority',
  label: 'Priority',
  options: INBOX_PRIORITIES.map((priority) => ({
    value: priority,
    label: STATUS_LOOKS.priority[priority].label,
  })),
};

/** The choices of the status and priority selects of a drawer. */
export const INBOX_STATUS_OPTIONS: ReadonlyArray<{ value: InboxStatus; label: string }> =
  INBOX_STATUSES.map((status) => ({ value: status, label: STATUS_LOOKS.inbox[status].label }));
export const INBOX_PRIORITY_OPTIONS: ReadonlyArray<{ value: InboxPriority; label: string }> =
  INBOX_PRIORITIES.map((priority) => ({
    value: priority,
    label: STATUS_LOOKS.priority[priority].label,
  }));

/** The names of what an event changed, in the history. */
const FIELD_NAMES = { STATUS: 'Status', PRIORITY: 'Priority', RESOLUTION: 'Resolution' } as const;

/** One history entry: a status or priority change, or a resolution written down. */
export type InboxTimelineEntry = TimelineEntry & { kind: 'STATUS' | 'PRIORITY' | 'RESOLUTION' };

/** The `NOTE` events, as the notes thread shows them. */
export function inboxNotesOf(events: readonly InboxEvent[]): ThreadNote[] {
  return events
    .filter((event) => event.kind === 'NOTE')
    .map((event) => ({
      id: event.id,
      message: event.message,
      authorName: event.admin?.displayName ?? null,
      createdAt: event.createdAt,
    }));
}

/**
 * The other events, as the history shows them. A status change keeps the note sent with it as its reason
 * (BE-0028); a resolution has no before and after, its text is the entry's reason.
 */
export function inboxTimelineOf(events: readonly InboxEvent[]): InboxTimelineEntry[] {
  const entries: InboxTimelineEntry[] = [];
  for (const event of events) {
    if (event.kind === 'NOTE') {
      continue;
    }
    const isResolution = event.kind === 'RESOLUTION';
    entries.push({
      id: event.id,
      kind: event.kind,
      field: FIELD_NAMES[event.kind],
      createdAt: event.createdAt,
      actorName: event.admin?.displayName ?? null,
      fromValue: isResolution ? null : event.fromValue,
      toValue: isResolution ? null : event.toValue,
      reason: resolutionReason(event, isResolution),
    });
  }
  return entries;
}

function resolutionReason(event: InboxEvent, isResolution: boolean): string | null {
  if (isResolution) {
    return event.message === '' ? 'The resolution was cleared.' : event.message;
  }
  return event.message === '' ? null : event.message;
}
