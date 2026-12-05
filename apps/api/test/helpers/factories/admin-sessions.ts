/**
 * Test-data factory for admin sessions: inserts a session row the same way the API does and returns the
 * raw cookie token. Use it for tests that need a session in a given state without walking the sign-in
 * flow (for example a full `ACTIVE` session before two-factor is involved).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { AdminSessionState } from '@zappyo/validation';

import { deriveCsrfToken, hashCsrfToken } from '#src/common/auth/csrf-token.js';
import { generateToken, sha256Hex } from '#src/common/crypto/index.js';
import { DEFAULT_ADMIN_SESSION_POLICY } from '#src/modules/admin-auth/admin-sessions.service.js';

export interface CreateAdminSessionOptions {
  state?: AdminSessionState;
  /** When the session starts; defaults to now. Pass the test's clock time. */
  now?: Date;
}

export interface CreatedAdminSession {
  id: string;
  token: string;
  csrfToken: string;
}

export async function createAdminSession(
  database: DatabaseClient,
  adminUserId: string,
  { state = 'ACTIVE', now = new Date() }: CreateAdminSessionOptions = {},
): Promise<CreatedAdminSession> {
  const token = generateToken();
  const csrfToken = deriveCsrfToken(token);
  const lifetime =
    state === 'ACTIVE'
      ? DEFAULT_ADMIN_SESSION_POLICY.absoluteLifetimeMs
      : DEFAULT_ADMIN_SESSION_POLICY.pendingLifetimeMs;
  const session = await database.adminSession.create({
    data: {
      adminUserId,
      tokenHash: sha256Hex(token),
      csrfTokenHash: hashCsrfToken(csrfToken),
      state,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + lifetime),
    },
    select: { id: true },
  });
  return { id: session.id, token, csrfToken };
}
