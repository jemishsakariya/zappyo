/**
 * Where the browser tests run. The admin panel is built and served on its own port, and it gets its own
 * API on its own port, started with the matching ADMIN_ORIGIN: the API accepts a change only when the
 * request's Origin is exactly the admin origin (kyp/backend/auth-and-permissions.md section 5). This also
 * keeps the tests away from a developer's running servers.
 */
export const ADMIN_TEST_PORT = 3101;
export const API_TEST_PORT = 4101;
/** The worker's status server; the worker itself takes jobs from the shared queue (media processing). */
export const WORKER_TEST_PORT = 4102;
export const ADMIN_TEST_ORIGIN = `http://localhost:${String(ADMIN_TEST_PORT)}`;
export const API_TEST_URL = `http://localhost:${String(API_TEST_PORT)}`;
