import {
  AdminSessionSummarySchema,
  type AdminSessionSummary,
  type PaginationQuery,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin auth routes (kyp/backend/api-design.md, admin auth). No React here: the hooks
 * that cache them are in auth.queries.ts.
 */

/** `GET /auth/sessions`: the signed-in admin's open sessions. */
export function listMySessions(
  params: PaginationQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminSessionSummary>> {
  return apiClient.list('/auth/sessions', AdminSessionSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `DELETE /auth/sessions/:sessionId`: ends one of my sessions. */
export function endMySession(sessionId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', `/auth/sessions/${encodeURIComponent(sessionId)}`);
}
