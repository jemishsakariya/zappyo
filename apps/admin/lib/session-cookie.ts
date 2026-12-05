import { isSecureOrigin } from './security-headers';

/*
 * The admin session cookie's name, the same rule as the API (kyp/backend/auth-and-permissions.md
 * section 4): over https it carries the `__Host-` prefix; over plain http (local development and tests)
 * it does not. The admin panel never reads the value; it only checks that the cookie is there and
 * passes it on to the API.
 */

export function adminSessionCookieName(adminOrigin: string): string {
  return isSecureOrigin(adminOrigin) ? '__Host-zappyo_admin' : 'zappyo_admin';
}
