/**
 * Headers the real website sends with a state-changing request: our website origin and, with a session, its
 * CSRF token (kyp/backend/auth-and-permissions.md section 5).
 */
import { deriveCsrfToken } from '#src/common/auth/csrf-token.js';

import { TEST_WEB_ORIGIN } from './build-test-app.js';

export const PLAYER_COOKIE = '__Host-zappyo_session';

/** For a route with a player session: origin and CSRF token. */
export function playerWriteHeaders(sessionToken: string): Record<string, string> {
  return { origin: TEST_WEB_ORIGIN, 'x-csrf-token': deriveCsrfToken(sessionToken) };
}

/** For a public website route (register, login, forgot and reset password): origin only. */
export const WEB_ORIGIN_HEADER: Record<string, string> = { origin: TEST_WEB_ORIGIN };
