/*
 * The admin pages anyone may open without a session (kyp/adminpanel/roles-and-permissions.md section 5,
 * layer 1). Every other path needs the session cookie, so a signed-out visitor is sent to sign in.
 */

const PUBLIC_PATHS = new Set([
  '/login',
  '/login/two-factor',
  '/forgot-password',
  '/reset-password',
  '/robots.txt',
  '/internal/health',
]);

/** True for the sign-in screens and the files and checks that must work without a session. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname);
}
