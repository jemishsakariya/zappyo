/**
 * Headers a real admin panel sends with a state-changing request: our admin origin and the session's CSRF
 * token (kyp/backend/auth-and-permissions.md section 5).
 */
import { deriveCsrfToken } from '#src/common/auth/csrf-token.js';

import { TEST_ADMIN_ORIGIN } from './build-test-app.js';

export const ADMIN_COOKIE = '__Host-zappyo_admin';

/** For a route with a session: origin and CSRF token. */
export function adminWriteHeaders(sessionToken: string): Record<string, string> {
  return { origin: TEST_ADMIN_ORIGIN, 'x-csrf-token': deriveCsrfToken(sessionToken) };
}

/** For a public admin route (login, forgot and reset password): origin only. */
export const ADMIN_ORIGIN_HEADER: Record<string, string> = { origin: TEST_ADMIN_ORIGIN };
