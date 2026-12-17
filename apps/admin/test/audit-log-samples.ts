import {
  AuditLogEntrySchema,
  type AuditLogEntry,
  type AuditLogListItem,
  type ListAuditLogsQuery,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/* Audit log entries for the viewer's tests (P7-AD-06), checked against the contract. */

export const ADMIN_ID = '0190b5a4-0000-7000-8000-00000000a001';
export const GAME_ENTITY_ID = '0190b5a4-0000-7000-8000-00000000b001';

export function sampleAuditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return AuditLogEntrySchema.parse({
    id: '0190b5a4-0000-7000-8000-00000000c001',
    createdAt: '2026-12-15T10:30:00.000Z',
    admin: { id: ADMIN_ID, displayName: 'Ana Admin', email: 'ana@example.test' },
    action: 'games.published',
    entityType: 'game',
    entityId: GAME_ENTITY_ID,
    summary: 'Published Car Racing',
    before: { status: 'DRAFT', title: 'Car Racing' },
    after: { status: 'PUBLISHED', title: 'Car Racing' },
    details: { reason: 'Ready for players' },
    userAgent: 'Mozilla/5.0 (test)',
    requestId: 'req-audit-1',
    ...overrides,
  });
}

/** The list row of an entry: what the list route returns. */
export function listItemOf(entry: AuditLogEntry): AuditLogListItem {
  return {
    id: entry.id,
    createdAt: entry.createdAt,
    admin: entry.admin,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    summary: entry.summary,
  };
}

/** One page of entries, filtered as the API would. */
export function auditPage(
  entries: readonly AuditLogEntry[],
  params: ListAuditLogsQuery,
): ListResult<AuditLogListItem> {
  const matching = entries.filter(
    (entry) =>
      (params.adminUserId === undefined || entry.admin?.id === params.adminUserId) &&
      (params.action === undefined || entry.action === params.action) &&
      (params.entityType === undefined || entry.entityType === params.entityType) &&
      (params.entityId === undefined || entry.entityId === params.entityId),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize).map(listItemOf),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
