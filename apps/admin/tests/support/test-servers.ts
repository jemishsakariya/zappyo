/**
 * Where the browser tests run. The admin panel is built and served on its own port, and it gets its own
 * API on its own port, started with the matching ADMIN_ORIGIN: the API accepts a change only when the
 * request's Origin is exactly the admin origin (kyp/backend/auth-and-permissions.md section 5). This also
 * keeps the tests away from a developer's running servers.
 *
 * The end-to-end tests can run against servers started elsewhere instead, the release stack of the nightly
 * run (P8-PL-11, decision 0034): `E2E_ADMIN_ORIGIN` and `E2E_API_URL` then name them. Set both in the real
 * environment, not in `.env`: the Playwright config reads this file before it loads `.env`.
 */
import { optionalEnv } from './test-env';

export const ADMIN_TEST_PORT = 3101;
export const API_TEST_PORT = 4101;
/** The worker's status server; the worker itself takes jobs from the shared queue (media processing). */
export const WORKER_TEST_PORT = 4102;
export const ADMIN_TEST_ORIGIN =
  optionalEnv('E2E_ADMIN_ORIGIN') ?? `http://localhost:${String(ADMIN_TEST_PORT)}`;
/** The API itself, not through a proxy: the tests' sign-in helper and the internal routes call it. */
export const API_TEST_URL =
  optionalEnv('E2E_API_URL') ?? `http://localhost:${String(API_TEST_PORT)}`;

/**
 * The admin session cookie's name at the test admin origin: `__Host-zappyo_admin`, with `Secure`, over
 * https (the release stack), `zappyo_admin` over plain http (kyp/backend/auth-and-permissions.md section 4).
 */
export const ADMIN_COOKIE_IS_SECURE = ADMIN_TEST_ORIGIN.startsWith('https:');
export const ADMIN_SESSION_COOKIE = ADMIN_COOKIE_IS_SECURE ? '__Host-zappyo_admin' : 'zappyo_admin';
