/** Queries for reading the audit log. There is no write here: entries are only added by `common/audit`. */
import type { DatabaseClient } from '@zappyo/database';

import type { PageWindow } from '../../common/http/paginate.js';

const DAY_MS = 86_400_000;

/** The list filters, already checked by `ListAuditLogsQuerySchema`. */
export interface AuditLogFilter {
  adminUserId?: string | undefined;
  action?: string | undefined;
  entityType?: string | undefined;
  entityId?: string | undefined;
  /** Calendar dates (UTC), both included. */
  from?: string | undefined;
  to?: string | undefined;
}

const ADMIN_SELECT = { select: { id: true, displayName: true, email: true } } as const;

const LIST_SELECT = {
  id: true,
  createdAt: true,
  action: true,
  entityType: true,
  entityId: true,
  summary: true,
  adminUser: ADMIN_SELECT,
} as const;

// Never `ipHash`: an entry is shown without the address it came from.
const ENTRY_SELECT = {
  ...LIST_SELECT,
  details: true,
  userAgent: true,
  requestId: true,
} as const;

export interface AuditLogsRepository {
  /** One page, newest first, and the total that match. */
  list(
    filter: AuditLogFilter,
    window: PageWindow,
  ): Promise<{ items: AuditLogListRow[]; total: number }>;
  findById(auditLogId: string): Promise<AuditLogEntryRow | null>;
}

/** The start of a calendar date (UTC), shifted by whole days. */
function startOfDay(date: string, plusDays = 0): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + plusDays * DAY_MS);
}

function whereOf(filter: AuditLogFilter) {
  return {
    ...(filter.adminUserId === undefined ? {} : { adminUserId: filter.adminUserId }),
    ...(filter.action === undefined ? {} : { action: filter.action }),
    ...(filter.entityType === undefined ? {} : { entityType: filter.entityType }),
    ...(filter.entityId === undefined ? {} : { entityId: filter.entityId }),
    createdAt: {
      ...(filter.from === undefined ? {} : { gte: startOfDay(filter.from) }),
      // `to` is included: everything before the next day starts.
      ...(filter.to === undefined ? {} : { lt: startOfDay(filter.to, 1) }),
    },
  };
}

async function findPage(database: DatabaseClient, filter: AuditLogFilter, window: PageWindow) {
  return database.auditLog.findMany({
    where: whereOf(filter),
    select: LIST_SELECT,
    // Ids are UUID v7, so they break ties in the order the entries were written.
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: window.skip,
    take: window.take,
  });
}

async function findEntry(database: DatabaseClient, auditLogId: string) {
  return database.auditLog.findUnique({ where: { id: auditLogId }, select: ENTRY_SELECT });
}

export type AuditLogListRow = Awaited<ReturnType<typeof findPage>>[number];
export type AuditLogEntryRow = NonNullable<Awaited<ReturnType<typeof findEntry>>>;

export function createAuditLogsRepository(database: DatabaseClient): AuditLogsRepository {
  return {
    async list(filter, window) {
      const [items, total] = await Promise.all([
        findPage(database, filter, window),
        database.auditLog.count({ where: whereOf(filter) }),
      ]);
      return { items, total };
    },

    findById: (auditLogId) => findEntry(database, auditLogId),
  };
}
