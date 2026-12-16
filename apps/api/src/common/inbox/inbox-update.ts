/**
 * What the contact inbox and the game reports inbox share (decision 0028 sections 2 and 9; BE-0026): how a
 * `PATCH` becomes a row change and its history events, the `OPEN` status filter, and the event row.
 *
 * Rules of a `PATCH`:
 * - Each value that really changes adds one event, in this order: `STATUS`, `PRIORITY`, `RESOLUTION`, then
 *   the note as a `NOTE`. A value sent unchanged adds nothing; a request that changes nothing saves nothing.
 * - A note sent with a status change is the reason for it: it becomes the `STATUS` event's message, not a
 *   `NOTE` of its own (decision 0028 section 9: hiding a game from a report gives the report a `STATUS`
 *   event with the same reason).
 * - Moving to `RESOLVED` or `DISMISSED` sets `resolvedAt`; moving back to `NEW` or `IN_PROGRESS` clears it.
 * - The admin who changes the status is remembered on the row (`handled by`, `resolved by`).
 */
import {
  OPEN_INBOX_STATUSES,
  type InboxEvent,
  type InboxEventKind,
  type InboxPriority,
  type InboxStatus,
  type InboxStatusFilter,
  type UpdateInboxItemBody,
} from '@zappyo/validation';

/** The fields of an inbox row a `PATCH` can change. */
export interface InboxState {
  status: InboxStatus;
  priority: InboxPriority;
  resolution: string;
  resolvedAt: Date | null;
}

/** One history row to insert. */
export interface InboxEventDraft {
  kind: InboxEventKind;
  fromValue: string | null;
  toValue: string | null;
  message: string;
}

export interface InboxUpdatePlan {
  /** The new values; empty when nothing changes. */
  change: Partial<InboxState>;
  /** `true` when the status changed (the row then records the admin). */
  statusChanged: boolean;
  events: InboxEventDraft[];
}

const CLOSED_STATUSES: readonly InboxStatus[] = ['RESOLVED', 'DISMISSED'];

export function isClosedInboxStatus(status: InboxStatus): boolean {
  return CLOSED_STATUSES.includes(status);
}

/** What a `PATCH` body changes on a row, and the events that record it. */
export function planInboxUpdate(
  before: InboxState,
  body: Omit<UpdateInboxItemBody, 'updatedAt'>,
  now: Date,
): InboxUpdatePlan {
  const change: Partial<InboxState> = {};
  const events: InboxEventDraft[] = [];
  const statusChanged = body.status !== undefined && body.status !== before.status;
  if (body.status !== undefined && statusChanged) {
    change.status = body.status;
    if (isClosedInboxStatus(body.status) !== isClosedInboxStatus(before.status)) {
      change.resolvedAt = isClosedInboxStatus(body.status) ? now : null;
    }
    events.push({
      kind: 'STATUS',
      fromValue: before.status,
      toValue: body.status,
      message: body.note ?? '',
    });
  }
  if (body.priority !== undefined && body.priority !== before.priority) {
    change.priority = body.priority;
    events.push({
      kind: 'PRIORITY',
      fromValue: before.priority,
      toValue: body.priority,
      message: '',
    });
  }
  if (body.resolution !== undefined && body.resolution !== before.resolution) {
    change.resolution = body.resolution;
    events.push({ kind: 'RESOLUTION', fromValue: null, toValue: null, message: body.resolution });
  }
  if (body.note !== undefined && !statusChanged) {
    events.push({ kind: 'NOTE', fromValue: null, toValue: null, message: body.note });
  }
  return { change, statusChanged, events };
}

/** The Prisma filter of a list's `status` query value (`OPEN` is `NEW` or `IN_PROGRESS`). */
export function inboxStatusWhere(filter: InboxStatusFilter | undefined): {
  status?: InboxStatus | { in: InboxStatus[] };
} {
  if (filter === undefined) {
    return {};
  }
  if (filter === 'OPEN') {
    return { status: { in: [...OPEN_INBOX_STATUSES] } };
  }
  return { status: filter };
}

/** An event row as Prisma loads it with its admin. */
export interface InboxEventRow {
  id: string;
  kind: InboxEventKind;
  fromValue: string | null;
  toValue: string | null;
  message: string;
  createdAt: Date;
  adminUser: { id: string; displayName: string } | null;
}

export function toInboxEvent(row: InboxEventRow): InboxEvent {
  return {
    id: row.id,
    kind: row.kind,
    fromValue: row.fromValue,
    toValue: row.toValue,
    message: row.message,
    admin: row.adminUser,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The time of the `index`-th event of one change: one millisecond apart, so the events of one `PATCH` keep
 * their order in the history (all rows of a transaction would otherwise share its start time).
 */
export function inboxEventTime(now: Date, index: number): Date {
  return new Date(now.getTime() + index);
}

/** What Prisma loads of an admin shown in an inbox. */
export const INBOX_ADMIN_SELECT = { id: true, displayName: true } as const;

/** The longest user agent kept on an inbox row, as in the audit log. */
export const INBOX_USER_AGENT_MAX_LENGTH = 512;

export function userAgentOf(userAgent: string | undefined): string | null {
  return userAgent === undefined ? null : userAgent.slice(0, INBOX_USER_AGENT_MAX_LENGTH);
}
