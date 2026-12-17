/**
 * A signed-in Super Admin for the load tests' admin requests (`pnpm db:seed:large -- --admin-session`):
 * an account without a password and one active session, written straight into the scratch database the
 * way the API stores them (a SHA-256 of the session token, and of the CSRF token derived from it:
 * apps/api/src/common/auth/csrf-token.ts). The token is printed once and never stored in clear. Scratch
 * databases only; nobody can sign in to this account with a password.
 */
import { createHash, randomBytes } from 'node:crypto';

import { SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';
import type pg from 'pg';

/** The account the load tests use. `.invalid` can never receive mail. */
export const LOAD_TEST_ADMIN_EMAIL = 'load-test@zappyo.invalid';
/** As long as an admin session may last (12 hours, admin-sessions.service.ts). */
const SESSION_HOURS = 12;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** What a client sends: the cookie value and the `x-csrf-token` of a write. */
export interface LoadTestAdminSession {
  token: string;
  csrfToken: string;
}

/** Makes (or keeps) the load-test admin and opens a new session for it. */
export async function createLoadTestAdminSession(
  client: pg.ClientBase,
): Promise<LoadTestAdminSession> {
  const admin = await client.query<{ id: string }>(
    `INSERT INTO admin_users (id, email, display_name, updated_at)
     VALUES (uuidv7(), $1, 'Load test', now())
     ON CONFLICT (email) WHERE deleted_at IS NULL DO UPDATE SET updated_at = now()
     RETURNING id`,
    [LOAD_TEST_ADMIN_EMAIL],
  );
  const adminUserId = admin.rows[0]?.id;
  if (adminUserId === undefined) {
    throw new Error('The load-test admin could not be written.');
  }
  await client.query(
    `INSERT INTO admin_user_roles (admin_user_id, role_id, updated_at)
     SELECT $1, id, now() FROM roles WHERE key = $2
     ON CONFLICT DO NOTHING`,
    [adminUserId, SUPER_ADMIN_ROLE_KEY],
  );
  const token = randomBytes(32).toString('base64url');
  const csrfToken = sha256Hex(`zappyo-csrf:${token}`);
  await client.query(
    `INSERT INTO admin_sessions (id, admin_user_id, token_hash, state, csrf_token_hash, last_seen_at,
       expires_at, updated_at)
     VALUES (uuidv7(), $1, $2, 'ACTIVE', $3, now(), now() + make_interval(hours => $4), now())`,
    [adminUserId, sha256Hex(token), sha256Hex(csrfToken), SESSION_HOURS],
  );
  return { token, csrfToken };
}
