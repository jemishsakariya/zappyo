/**
 * The CSRF token of a session (kyp/backend/auth-and-permissions.md section 5). It is derived from the raw
 * session token, so the server can hand it out again on every `GET …/auth/session` without storing it in
 * plain text: only its SHA-256 hash is stored. A page that cannot read the HTTP-only cookie cannot compute it.
 */
import { sha256Hex } from '../crypto/index.js';

export function deriveCsrfToken(sessionToken: string): string {
  return sha256Hex(`zappyo-csrf:${sessionToken}`);
}

export function hashCsrfToken(csrfToken: string): string {
  return sha256Hex(csrfToken);
}
