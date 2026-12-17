import {
  AuditLogEntrySchema,
  AuditLogListItemSchema,
  type AuditLogEntry,
  type AuditLogListItem,
  type ListAuditLogsQuery,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the audit log routes (kyp/backend/api-design.md, audit logs; P7-BE-09). Both need
 * `audit-logs.view`. The log is read only: there is no route that changes or deletes an entry.
 */

/** `GET /audit-logs`: a page of entries, newest first, filtered by admin, action, entity and dates. */
export function listAuditLogs(
  params: ListAuditLogsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AuditLogListItem>> {
  return apiClient.list('/audit-logs', AuditLogListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /audit-logs/:id`: one entry with its before and after values, details and request id. */
export function getAuditLog(auditLogId: string, signal?: AbortSignal): Promise<AuditLogEntry> {
  return apiClient.get(`/audit-logs/${encodeURIComponent(auditLogId)}`, AuditLogEntrySchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}
