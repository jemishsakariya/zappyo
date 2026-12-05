import {
  AdminSessionSummarySchema,
  ForgotPasswordResultSchema,
  RecoveryCodesSchema,
  TotpEnrolmentSchema,
  type AdminSessionSummary,
  type ForgotPasswordBody,
  type PaginationQuery,
  type RecoveryCodes,
  type ResetPasswordBody,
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

/** `POST /auth/password/forgot`: emails a reset link if the account exists. Answers the same either way. */
export async function requestPasswordReset(body: ForgotPasswordBody): Promise<void> {
  await apiClient.send('POST', '/auth/password/forgot', ForgotPasswordResultSchema, { body });
}

/** `POST /auth/password/reset`: the token from a reset or invite link, and the new password. */
export function resetPassword(body: ResetPasswordBody): Promise<void> {
  return apiClient.sendWithoutData('POST', '/auth/password/reset', { body });
}
