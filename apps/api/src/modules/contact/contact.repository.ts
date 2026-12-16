/**
 * Database queries for contact messages and their history (`contact_submissions`,
 * `contact_submission_events`). Methods that change data take the caller's transaction.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type {
  CONTACT_SUBMISSION_SORT_FIELDS,
  InboxPriority,
  InboxStatusFilter,
} from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';
import {
  INBOX_ADMIN_SELECT,
  inboxEventTime,
  inboxStatusWhere,
  type InboxEventDraft,
  type InboxState,
} from '../../common/inbox/index.js';

export type Database = DatabaseClient | Transaction;

const DETAIL_INCLUDE = {
  handledByAdmin: { select: INBOX_ADMIN_SELECT },
  events: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    include: { adminUser: { select: INBOX_ADMIN_SELECT } },
  },
};

async function findDetail(database: Database, contactSubmissionId: string) {
  return database.contactSubmission.findUnique({
    where: { id: contactSubmissionId },
    include: DETAIL_INCLUDE,
  });
}

export type ContactSubmissionRow = NonNullable<Awaited<ReturnType<typeof findDetail>>>;
export type ContactSubmissionListRow = Omit<ContactSubmissionRow, 'handledByAdmin' | 'events'>;

export interface NewContactSubmission {
  name: string;
  email: string;
  subject: string;
  message: string;
  inquiryType: string;
  ipHash: string;
  userAgent: string | null;
}

export interface ContactSubmissionFilter {
  status?: InboxStatusFilter | undefined;
  inquiryType?: string | undefined;
  priority?: InboxPriority | undefined;
  q?: string | undefined;
  sort: { field: (typeof CONTACT_SUBMISSION_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface ContactRepository {
  create(transaction: Transaction, row: NewContactSubmission): Promise<{ id: string }>;
  findById(database: Database, contactSubmissionId: string): Promise<ContactSubmissionRow | null>;
  list(
    filter: ContactSubmissionFilter,
    window: PageWindow,
  ): Promise<{ items: ContactSubmissionListRow[]; total: number }>;
  /**
   * Saves the change if the row still has `readUpdatedAt`, and records who changed the status. `false` when
   * someone changed it first.
   */
  update(
    transaction: Transaction,
    contactSubmissionId: string,
    change: Partial<InboxState> & { handledByAdminId?: string },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Adds the events in order: each is one millisecond after the one before, so the history keeps it. */
  addEvents(
    transaction: Transaction,
    contactSubmissionId: string,
    adminUserId: string,
    events: readonly InboxEventDraft[],
    now: Date,
  ): Promise<void>;
  /** Messages still open (`NEW`, `IN_PROGRESS`), for the inbox counts. */
  countOpen(database: Database): Promise<number>;
}

function whereOf(filter: ContactSubmissionFilter) {
  return {
    ...inboxStatusWhere(filter.status),
    ...(filter.inquiryType === undefined ? {} : { inquiryType: filter.inquiryType }),
    ...(filter.priority === undefined ? {} : { priority: filter.priority }),
    ...(filter.q === undefined
      ? {}
      : {
          OR: [
            { name: { contains: filter.q, mode: 'insensitive' as const } },
            { email: { contains: filter.q, mode: 'insensitive' as const } },
            { subject: { contains: filter.q, mode: 'insensitive' as const } },
          ],
        }),
  };
}

export function createContactRepository(database: DatabaseClient): ContactRepository {
  return {
    async create(transaction, row) {
      return transaction.contactSubmission.create({ data: row, select: { id: true } });
    },

    findById: findDetail,

    async list(filter, window) {
      const where = whereOf(filter);
      const { field, direction } = filter.sort;
      const [items, total] = await Promise.all([
        database.contactSubmission.findMany({
          where,
          orderBy: [{ [field]: direction }, { createdAt: 'desc' }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.contactSubmission.count({ where }),
      ]);
      return { items, total };
    },

    async update(transaction, contactSubmissionId, change, readUpdatedAt, now) {
      const { count } = await transaction.contactSubmission.updateMany({
        where: { id: contactSubmissionId, updatedAt: readUpdatedAt },
        data: { ...change, updatedAt: now },
      });
      return count === 1;
    },

    async addEvents(transaction, contactSubmissionId, adminUserId, events, now) {
      await transaction.contactSubmissionEvent.createMany({
        data: events.map((event, index) => ({
          ...event,
          contactSubmissionId,
          adminUserId,
          createdAt: inboxEventTime(now, index),
        })),
      });
    },

    async countOpen(client) {
      return client.contactSubmission.count({ where: inboxStatusWhere('OPEN') });
    },
  };
}
