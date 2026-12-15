/*
 * The player session's CSRF token, kept in this browser tab's memory only (never in storage, never in a
 * cookie the page can read). The session hook sets it from `GET /v1/auth/session` and login, and clears it
 * on logout; `apiRequest` sends it with every browser request that changes something
 * (kyp/frontend/security.md; backend BE-0020).
 */

let current: string | null = null;

/** The token of the signed-in player's session, or `null` for a visitor. */
export function csrfToken(): string | null {
  return current;
}

/** Keeps the token of a new session, or forgets it (`null`) when the session ends. */
export function setCsrfToken(token: string | null): void {
  current = token;
}
