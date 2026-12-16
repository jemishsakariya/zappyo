/**
 * Contracts of the player account routes `/v1/auth/…` (kyp/backend/api-design.md, player-auth; decision
 * BE-0020). Players are separate from admins (BE-0002): their own table, cookie and rules.
 */
import { z } from 'zod';

import { BotCheckTokenSchema } from '../common/bot-check.js';
import { EmailSchema } from '../common/email.js';
import { IdSchema } from '../common/ids.js';
import { PASSWORD_MAX_LENGTH_LIMIT, PlayerNewPasswordSchema } from '../common/passwords.js';
import {
  PlayerPreferencesChangeSchema,
  PlayerPreferencesSchema,
} from './player-preferences.schemas.js';

/** A player's public name, as they choose it. */
export const PlayerDisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(50, 'Use at most 50 characters.');

/** Tokens from the emailed links: 32 random bytes in base64url (43 characters). */
const LinkTokenSchema = z.string().min(20).max(200);

const CurrentPasswordSchema = z
  .string()
  .min(1, 'Enter your password.')
  .max(PASSWORD_MAX_LENGTH_LIMIT);

/** `POST /v1/auth/register`. */
export const PlayerRegisterBodySchema = z.strictObject({
  email: EmailSchema,
  password: PlayerNewPasswordSchema,
  displayName: PlayerDisplayNameSchema,
  /** The Turnstile token (decision 0029); the API refuses the request without a valid one. */
  botCheckToken: BotCheckTokenSchema,
});

/**
 * The answer to register and to forgot-password: the same text whether the email already had an account or
 * not, so neither tells who has one.
 */
export const PlayerAuthMessageSchema = z.object({ message: z.string() });

/** `POST /v1/auth/verify-email`: the token from the link in the email. */
export const VerifyEmailBodySchema = z.strictObject({ token: LinkTokenSchema });

/** `POST /v1/auth/login`. */
export const PlayerLoginBodySchema = z.strictObject({
  email: EmailSchema,
  password: CurrentPasswordSchema,
});

/** The signed-in player as the website sees them. */
export const PlayerSchema = z.object({
  id: IdSchema,
  email: z.string(),
  displayName: z.string(),
  /** Login-only features (cloud favorites, saved progress) need a confirmed email. */
  isEmailVerified: z.boolean(),
  /** What the player chose on the website (decision BE-0024). */
  preferences: PlayerPreferencesSchema,
});

/**
 * `GET /v1/auth/session`: the player and the CSRF token for changes, or `null` for both when nobody is
 * signed in (a visitor, or a session that ended).
 */
export const PlayerCurrentSessionSchema = z.object({
  player: PlayerSchema.nullable(),
  /** Send it back in the `X-CSRF-Token` header of every POST, PATCH, PUT and DELETE. */
  csrfToken: z.string().nullable(),
});

/** `POST /v1/auth/password/forgot`. */
export const PlayerForgotPasswordBodySchema = z.strictObject({ email: EmailSchema });

/** `POST /v1/auth/password/reset`: the token from the link and the new password. */
export const PlayerResetPasswordBodySchema = z.strictObject({
  token: LinkTokenSchema,
  password: PlayerNewPasswordSchema,
});

/** `POST /v1/auth/password/change`. */
export const PlayerChangePasswordBodySchema = z.strictObject({
  currentPassword: CurrentPasswordSchema,
  newPassword: PlayerNewPasswordSchema,
});

/** `PATCH /v1/auth/account`: a new name, some preferences, or both (decision BE-0024). */
export const UpdatePlayerAccountBodySchema = z
  .strictObject({
    displayName: PlayerDisplayNameSchema,
    preferences: PlayerPreferencesChangeSchema,
  })
  .partial()
  .refine((body) => body.displayName !== undefined || body.preferences !== undefined, {
    message: 'Send a display name or preferences.',
  });

/** `DELETE /v1/auth/account`: the current password, so a session left open cannot delete the account. */
export const DeletePlayerAccountBodySchema = z.strictObject({ password: CurrentPasswordSchema });

export type PlayerRegisterBody = z.infer<typeof PlayerRegisterBodySchema>;
export type PlayerAuthMessage = z.infer<typeof PlayerAuthMessageSchema>;
export type VerifyEmailBody = z.infer<typeof VerifyEmailBodySchema>;
export type PlayerLoginBody = z.infer<typeof PlayerLoginBodySchema>;
export type Player = z.infer<typeof PlayerSchema>;
export type PlayerCurrentSession = z.infer<typeof PlayerCurrentSessionSchema>;
export type PlayerForgotPasswordBody = z.infer<typeof PlayerForgotPasswordBodySchema>;
export type PlayerResetPasswordBody = z.infer<typeof PlayerResetPasswordBodySchema>;
export type PlayerChangePasswordBody = z.infer<typeof PlayerChangePasswordBodySchema>;
export type UpdatePlayerAccountBody = z.infer<typeof UpdatePlayerAccountBodySchema>;
export type DeletePlayerAccountBody = z.infer<typeof DeletePlayerAccountBodySchema>;
