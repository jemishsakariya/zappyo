/**
 * What the contact inbox and the game reports inbox share (decision 0028 sections 2 and 9): their status,
 * priority and event enums, the event row, the edit body, and `GET /v1/admin/inbox-counts`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';

export const INBOX_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'] as const;
export const InboxStatusSchema = z.enum(INBOX_STATUSES);

/** Statuses that still need someone: what the sidebar counts and the inbox shows by default. */
export const OPEN_INBOX_STATUSES = ['NEW', 'IN_PROGRESS'] as const;

/**
 * How long a closed contact message or game report is kept (kyp/backend/database-design.md section 14):
 * `purge-old-inbox-items` deletes one once it was received and closed more than this many days ago. Open
 * items are never deleted. A constant, not a setting, as the other kept-records periods are (BE-0033).
 */
export const INBOX_RETENTION_DAYS = 730;

/** A list filter: one status, or `OPEN` for `NEW` and `IN_PROGRESS` together. */
export const InboxStatusFilterSchema = z.enum([...INBOX_STATUSES, 'OPEN']);

export const INBOX_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export const InboxPrioritySchema = z.enum(INBOX_PRIORITIES);

/** `NOTE`: a staff note. The others record a change, with `fromValue` and `toValue`. */
export const INBOX_EVENT_KINDS = ['NOTE', 'STATUS', 'PRIORITY', 'RESOLUTION'] as const;
export const InboxEventKindSchema = z.enum(INBOX_EVENT_KINDS);

/** The admin who wrote a note or made a change. */
export const InboxAdminSchema = z.object({ id: IdSchema, displayName: z.string() });

/** One row of an item's history, oldest first. Rows are never changed (a database trigger). */
export const InboxEventSchema = z.object({
  id: IdSchema,
  kind: InboxEventKindSchema,
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  /** The note, or the reason given with a change. Plain text. */
  message: z.string(),
  /** `null` when the system made the change. */
  admin: InboxAdminSchema.nullable(),
  createdAt: z.iso.datetime(),
});

const InboxNoteSchema = z
  .string()
  .trim()
  .min(1, 'Write a note.')
  .max(5_000, 'Use at most 5,000 characters.');

/**
 * `PATCH` of a contact message or game report: any of status, priority, a note and the resolution. Each
 * change adds one event. A note sent with a status change is that change's reason (the `STATUS` event's
 * message); otherwise it adds a `NOTE` event.
 */
export const UpdateInboxItemBodySchema = z
  .strictObject({
    status: InboxStatusSchema.optional(),
    priority: InboxPrioritySchema.optional(),
    note: InboxNoteSchema.optional(),
    resolution: z.string().trim().max(5_000, 'Use at most 5,000 characters.').optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/**
 * `GET /v1/admin/inbox-counts`: the sidebar badges and the dashboard card. A count is `null` when the
 * caller may not open that list (`submissions.view`, `contact.manage`, `reports.manage`).
 */
export const InboxCountsSchema = z.object({
  /** Submissions in `PENDING_REVIEW`. */
  submissionsPendingReview: z.number().int().min(0).nullable(),
  /** Contact messages in `NEW` or `IN_PROGRESS`. */
  contactOpen: z.number().int().min(0).nullable(),
  /** Game reports in `NEW` or `IN_PROGRESS`. */
  gameReportsOpen: z.number().int().min(0).nullable(),
});

export type InboxStatus = z.infer<typeof InboxStatusSchema>;
export type InboxStatusFilter = z.infer<typeof InboxStatusFilterSchema>;
export type InboxPriority = z.infer<typeof InboxPrioritySchema>;
export type InboxEventKind = z.infer<typeof InboxEventKindSchema>;
export type InboxEvent = z.infer<typeof InboxEventSchema>;
export type UpdateInboxItemBody = z.infer<typeof UpdateInboxItemBodySchema>;
export type InboxCounts = z.infer<typeof InboxCountsSchema>;
