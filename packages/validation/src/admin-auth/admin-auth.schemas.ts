/**
 * Contracts of the admin sign-in routes `/v1/admin/auth/…` (kyp/backend/api-design.md, admin auth).
 */
import { z } from 'zod';

import { DisplayNameSchema } from '../common/display-name.js';
import { EmailSchema } from '../common/email.js';
import { IdSchema } from '../common/ids.js';
import { AdminNewPasswordSchema } from '../common/passwords.js';
import { PermissionKeySchema } from '../permissions/permissions.js';

/** Passwords are limited to 128 characters (kyp/backend/auth-and-permissions.md section 2). */
export const PASSWORD_MAX_LENGTH = 128;

export const AdminLoginBodySchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
});

/**
 * What happens after a correct password. Two-factor is optional (decision 0019): an admin who turned it on
 * must type a code next (`VERIFY_TOTP`); for anyone else the session is already full (`SIGNED_IN`).
 */
export const AdminLoginNextStepSchema = z.enum(['VERIFY_TOTP', 'SIGNED_IN']);

export const AdminLoginResultSchema = z.object({ next: AdminLoginNextStepSchema });

/** `PENDING_TOTP`: the password was right and the two-factor code is still to come. `ACTIVE`: a full session. */
export const AdminSessionStateSchema = z.enum(['PENDING_TOTP', 'ACTIVE']);

/** `GET /v1/admin/auth/session`: who is signed in, what they may do and the CSRF token for changes. */
export const AdminCurrentSessionSchema = z.object({
  admin: z.object({ id: IdSchema, email: z.string(), displayName: z.string() }),
  state: AdminSessionStateSchema,
  roles: z.array(z.object({ key: z.string(), name: z.string() })),
  permissions: z.array(PermissionKeySchema),
  /** Send it back in the `X-CSRF-Token` header of every POST, PATCH, PUT and DELETE. */
  csrfToken: z.string(),
  /** The session ends at this time however active the admin is (absolute lifetime). */
  expiresAt: z.iso.datetime(),
  /**
   * A full session also ends after this many seconds without a request. The admin panel warns shortly
   * before (kyp/adminpanel/roles-and-permissions.md section 7).
   */
  idleTimeoutSeconds: z.number().int().positive(),
});

/** One of my sessions, in `GET /v1/admin/auth/sessions`. */
export const AdminSessionSummarySchema = z.object({
  id: IdSchema,
  state: AdminSessionStateSchema,
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  isCurrent: z.boolean(),
});

export const AdminSessionParamsSchema = z.object({ sessionId: IdSchema });

/** `PATCH …/auth/profile`: what an admin may change about themselves on My account. */
export const UpdateMyProfileBodySchema = z.strictObject({ displayName: DisplayNameSchema });

/** The answer to `PATCH …/auth/profile`. */
export const MyProfileSchema = z.object({ displayName: z.string() });

export type AdminLoginBody = z.infer<typeof AdminLoginBodySchema>;
export type AdminLoginNextStep = z.infer<typeof AdminLoginNextStepSchema>;
export type AdminLoginResult = z.infer<typeof AdminLoginResultSchema>;
export type AdminSessionState = z.infer<typeof AdminSessionStateSchema>;
export type AdminCurrentSession = z.infer<typeof AdminCurrentSessionSchema>;
export type AdminSessionSummary = z.infer<typeof AdminSessionSummarySchema>;
export type UpdateMyProfileBody = z.infer<typeof UpdateMyProfileBodySchema>;
export type MyProfile = z.infer<typeof MyProfileSchema>;

// ── Two-factor ────────────────────────────────────────────────────────────────────────────────────────

/** `POST …/totp/enrol`: the new secret, to scan as a QR code (from `otpauthUrl`) or type in by hand. */
export const TotpEnrolmentSchema = z.object({
  secret: z.string(),
  otpauthUrl: z.string(),
});

/** The six-digit code from the authenticator app. */
export const TotpConfirmBodySchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the six-digit code from your app.'),
});

/** `POST …/totp/verify`: the six-digit code, or one of the recovery codes. */
export const TotpVerifyBodySchema = z.strictObject({
  code: z.string().trim().min(6, 'Enter your code.').max(20),
});

/** How the admin passed the two-factor step. */
export const TotpVerifyMethodSchema = z.enum(['TOTP', 'RECOVERY_CODE']);

/**
 * `POST …/totp/verify`: the session is now full. After a recovery code the sign-in screen tells the admin
 * how many unused codes are left, so they re-enrol before they run out.
 */
export const TotpVerifyResultSchema = z.object({
  method: TotpVerifyMethodSchema,
  recoveryCodesLeft: z.number().int().min(0),
});

/** `GET …/totp`: whether two-factor is on for the signed-in admin (shown on My account). */
export const TwoFactorStatusSchema = z.object({
  isEnabled: z.boolean(),
  /** When two-factor was last set up; `null` while it is off. */
  enabledAt: z.iso.datetime().nullable(),
  /** Unused recovery codes; `0` while two-factor is off. */
  recoveryCodesLeft: z.number().int().min(0),
});

/** `POST …/totp/disable`: turning two-factor off needs the password again. */
export const DisableTwoFactorBodySchema = z.strictObject({
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
});

/** Shown once: the admin must save them. */
export const RecoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });

export const RegenerateRecoveryCodesBodySchema = z.strictObject({
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
});

export type TotpConfirmBody = z.infer<typeof TotpConfirmBodySchema>;
export type TotpVerifyBody = z.infer<typeof TotpVerifyBodySchema>;
export type TotpEnrolment = z.infer<typeof TotpEnrolmentSchema>;
export type TotpVerifyResult = z.infer<typeof TotpVerifyResultSchema>;
export type RecoveryCodes = z.infer<typeof RecoveryCodesSchema>;
export type TwoFactorStatus = z.infer<typeof TwoFactorStatusSchema>;
export type DisableTwoFactorBody = z.infer<typeof DisableTwoFactorBodySchema>;
export type RegenerateRecoveryCodesBody = z.infer<typeof RegenerateRecoveryCodesBodySchema>;

// ── Passwords ─────────────────────────────────────────────────────────────────────────────────────────

/** `POST …/password/forgot`. The answer is always the same, whether the email exists or not. */
export const ForgotPasswordBodySchema = z.strictObject({ email: EmailSchema });

/** `POST …/password/reset`: the token from the reset or invite link, and the new password. */
export const ResetPasswordBodySchema = z.strictObject({
  token: z.string().min(20).max(200),
  password: AdminNewPasswordSchema,
});

/** `POST …/password/change`. */
export const ChangePasswordBodySchema = z.strictObject({
  currentPassword: z.string().min(1, 'Enter your current password.').max(PASSWORD_MAX_LENGTH),
  newPassword: AdminNewPasswordSchema,
});

/** The answer to `POST …/password/forgot`: the same text whether the email has an account or not. */
export const ForgotPasswordResultSchema = z.object({ message: z.string() });

export type ForgotPasswordResult = z.infer<typeof ForgotPasswordResultSchema>;
export type ForgotPasswordBody = z.infer<typeof ForgotPasswordBodySchema>;
export type ResetPasswordBody = z.infer<typeof ResetPasswordBodySchema>;
export type ChangePasswordBody = z.infer<typeof ChangePasswordBodySchema>;
