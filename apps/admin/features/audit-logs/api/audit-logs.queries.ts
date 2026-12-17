import type { AuditLogEntry, AuditLogListItem, ListAuditLogsQuery } from '@zappyo/validation';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { getAuditLog, listAuditLogs } from './audit-logs.api';

/** Cache keys of the audit log (kyp/adminpanel/conventions.md section 1). */
export const auditLogKeys = {
  all: ['audit-logs'] as const,
  list: (params: ListAuditLogsQuery) => [...auditLogKeys.all, 'list', params] as const,
  detail: (auditLogId: string) => [...auditLogKeys.all, 'detail', auditLogId] as const,
};

/** One page of the log; the previous page stays on screen while the next loads. */
export function useAuditLogs(
  params: ListAuditLogsQuery,
): UseQueryResult<ListResult<AuditLogListItem>> {
  return useQuery({
    queryKey: auditLogKeys.list(params),
    queryFn: ({ signal }) => listAuditLogs(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One entry, while its drawer is open. An entry never changes, so it is not read again. */
export function useAuditLog(auditLogId: string | null): UseQueryResult<AuditLogEntry> {
  return useQuery({
    queryKey: auditLogKeys.detail(auditLogId ?? ''),
    queryFn: ({ signal }) => getAuditLog(auditLogId ?? '', signal),
    enabled: auditLogId !== null,
    staleTime: Infinity,
  });
}

/** What the newest entry of a kind is looked up by: an action on one entity. */
export type LatestEntryFilter = Pick<ListAuditLogsQuery, 'action' | 'entityType' | 'entityId'>;

/**
 * The newest entry for an action on one entity ("who changed the feature flags last"), or `null` when
 * there is none. `enabled` is false without `audit-logs.view`, so nothing is asked.
 */
export function useLatestAuditEntry(
  filter: LatestEntryFilter,
  enabled: boolean,
): UseQueryResult<AuditLogListItem | null> {
  const params: ListAuditLogsQuery = { page: 1, pageSize: 1, ...filter };
  return useQuery({
    queryKey: [...auditLogKeys.list(params), 'latest'],
    queryFn: async ({ signal }) => {
      const page = await listAuditLogs(params, signal);
      return page.data[0] ?? null;
    },
    enabled,
    retry: false,
  });
}
