import {
  AdminSessionSummarySchema,
  RecoveryCodesSchema,
  TotpEnrolmentSchema,
  type AdminSessionSummary,
  type PaginationQuery,
  type RecoveryCodes,
  type TotpConfirmBody,
  type TotpEnrolment,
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

/** `POST /auth/totp/enrol`: a new secret to scan. Each call replaces the one not yet confirmed. */
export function startTotpEnrolment(): Promise<TotpEnrolment> {
  return apiClient.send('POST', '/auth/totp/enrol', TotpEnrolmentSchema);
}

/** `POST /auth/totp/confirm`: the first code from the app. Returns the recovery codes, shown once. */
export function confirmTotpEnrolment(body: TotpConfirmBody): Promise<RecoveryCodes> {
  return apiClient.send('POST', '/auth/totp/confirm', RecoveryCodesSchema, { body });
}
