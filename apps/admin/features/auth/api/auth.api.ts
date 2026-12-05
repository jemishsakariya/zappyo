import {
  AdminCurrentSessionSchema,
  AdminSessionSummarySchema,
  ForgotPasswordResultSchema,
  MyProfileSchema,
  RecoveryCodesSchema,
  TotpEnrolmentSchema,
  TwoFactorStatusSchema,
  type AdminSessionSummary,
  type ChangePasswordBody,
  type DisableTwoFactorBody,
  type MyProfile,
  type ForgotPasswordBody,
  type PaginationQuery,
  type RecoveryCodes,
  type RegenerateRecoveryCodesBody,
  type ResetPasswordBody,
  type TotpConfirmBody,
  type TotpEnrolment,
  type TwoFactorStatus,
  type UpdateMyProfileBody,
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

/** `POST /auth/sessions/end-others`: ends every session of mine except this one. */
export function endMyOtherSessions(): Promise<void> {
  return apiClient.sendWithoutData('POST', '/auth/sessions/end-others');
}

/** `PATCH /auth/profile`: changes my name. */
export function updateMyProfile(body: UpdateMyProfileBody): Promise<MyProfile> {
  return apiClient.send('PATCH', '/auth/profile', MyProfileSchema, { body });
}

/**
 * `POST /auth/password/change`: my other sessions end and this one gets a new token, so the CSRF token
 * the panel holds is read again from the session before the next change.
 */
export async function changeMyPassword(body: ChangePasswordBody): Promise<void> {
  await apiClient.sendWithoutData('POST', '/auth/password/change', { body });
  const session = await apiClient.get('/auth/session', AdminCurrentSessionSchema);
  apiClient.setCsrfToken(session.csrfToken);
}

/** `POST /auth/recovery-codes/regenerate`: ten new codes, shown once. The old ones stop working. */
export function regenerateRecoveryCodes(body: RegenerateRecoveryCodesBody): Promise<RecoveryCodes> {
  return apiClient.send('POST', '/auth/recovery-codes/regenerate', RecoveryCodesSchema, { body });
}

/** `GET /auth/totp`: whether two-factor is on for me, and how many recovery codes are left. */
export function getTwoFactorStatus(signal?: AbortSignal): Promise<TwoFactorStatus> {
  return apiClient.get('/auth/totp', TwoFactorStatusSchema, signal === undefined ? {} : { signal });
}

/** `POST /auth/totp/disable`: turns two-factor off. Needs the password again. */
export function disableTwoFactor(body: DisableTwoFactorBody): Promise<void> {
  return apiClient.sendWithoutData('POST', '/auth/totp/disable', { body });
}

/** `POST /auth/totp/enrol`: a new secret to scan. Each call replaces the one not yet confirmed. */
export function startTotpEnrolment(): Promise<TotpEnrolment> {
  return apiClient.send('POST', '/auth/totp/enrol', TotpEnrolmentSchema);
}

/**
 * `POST /auth/totp/confirm`: the first code from the app. Two-factor is then on and my other sessions end.
 * Returns the recovery codes, shown once.
 */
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
