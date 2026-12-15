import {
  dataOf,
  PlayerAuthMessageSchema,
  PlayerCurrentSessionSchema,
  PlayerSchema,
  type DeletePlayerAccountBody,
  type Player,
  type PlayerCurrentSession,
  type PlayerLoginBody,
  type PlayerRegisterBody,
  type PlayerResetPasswordBody,
  type UpdatePlayerAccountBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiRequest } from './api-client';

/*
 * Player accounts, from the browser (`/v1/auth/…`, backend BE-0020 and BE-0024). The session is an
 * `HttpOnly` cookie the API sets; the page only learns who is signed in and the CSRF token, and keeps them
 * in memory (the session hook). Never cached.
 */

const SessionResponseSchema = dataOf(PlayerCurrentSessionSchema);
const LoginResponseSchema = dataOf(z.object({ player: PlayerSchema, csrfToken: z.string() }));
const MessageResponseSchema = dataOf(PlayerAuthMessageSchema);
const PlayerResponseSchema = dataOf(PlayerSchema);
/** The answer of a route that answers `204 No Content`. */
const NoContentSchema = z.undefined();

/** Who is signed in in this browser, with the session's CSRF token; nulls for a visitor. */
export async function getSession(signal?: AbortSignal): Promise<PlayerCurrentSession> {
  const response = await apiRequest('/v1/auth/session', {
    schema: SessionResponseSchema,
    ...(signal === undefined ? {} : { signal }),
  });
  return response.data;
}

/** Creates an account and emails a confirmation link. The message is the same for every email. */
export async function register(body: PlayerRegisterBody): Promise<string> {
  const response = await apiRequest('/v1/auth/register', {
    schema: MessageResponseSchema,
    method: 'POST',
    body,
  });
  return response.data.message;
}

/** Logs in: the API sets the session cookie and answers the player and the new CSRF token. */
export async function login(body: PlayerLoginBody): Promise<{ player: Player; csrfToken: string }> {
  const response = await apiRequest('/v1/auth/login', {
    schema: LoginResponseSchema,
    method: 'POST',
    body,
  });
  return response.data;
}

/** Logs out of this browser. */
export async function logout(): Promise<void> {
  await apiRequest('/v1/auth/logout', { schema: NoContentSchema, method: 'POST' });
}

/** Confirms the email with the token from the emailed link. */
export async function verifyEmail(token: string): Promise<void> {
  await apiRequest('/v1/auth/verify-email', {
    schema: NoContentSchema,
    method: 'POST',
    body: { token },
  });
}

/** Emails the signed-in player a new confirmation link. */
export async function resendVerification(): Promise<void> {
  await apiRequest('/v1/auth/verify-email/resend', { schema: NoContentSchema, method: 'POST' });
}

/** Emails a link to set a new password. The message is the same for every email. */
export async function forgotPassword(email: string): Promise<string> {
  const response = await apiRequest('/v1/auth/password/forgot', {
    schema: MessageResponseSchema,
    method: 'POST',
    body: { email },
  });
  return response.data.message;
}

/** Sets a new password with the token from the emailed link (and logs out everywhere). */
export async function resetPassword(body: PlayerResetPasswordBody): Promise<void> {
  await apiRequest('/v1/auth/password/reset', {
    schema: NoContentSchema,
    method: 'POST',
    body,
  });
}

/** Changes the player's name or preferences; answers the player as saved. */
export async function updateAccount(body: UpdatePlayerAccountBody): Promise<Player> {
  const response = await apiRequest('/v1/auth/account', {
    schema: PlayerResponseSchema,
    method: 'PATCH',
    body,
  });
  return response.data;
}

/** Deletes the account for good, after checking the password. The API clears the session cookie. */
export async function deleteAccount(body: DeletePlayerAccountBody): Promise<void> {
  await apiRequest('/v1/auth/account', { schema: NoContentSchema, method: 'DELETE', body });
}
