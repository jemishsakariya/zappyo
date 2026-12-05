/**
 * A signed-in admin for route tests: an active account with the given permissions (or built-in roles) and
 * a full session, without walking the password and two-factor flow. Pass `cookies` and, for writes,
 * `writeHeaders` to `app.inject()`.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PermissionKey } from '@zappyo/validation';

import { ADMIN_COOKIE, adminWriteHeaders } from './admin-requests.js';
import { createAdminSession, createAdminUser } from './factories/index.js';

export interface SignedInAdmin {
  adminUserId: string;
  email: string;
  sessionId: string;
  token: string;
  cookies: Record<string, string>;
  writeHeaders: Record<string, string>;
}

export interface LoginAsAdminOptions {
  permissions?: readonly PermissionKey[];
  roleKeys?: readonly string[];
  /** Start time of the session; pass the test clock's time when the test moves time. */
  now?: Date;
}

export async function loginAsAdmin(
  database: DatabaseClient,
  { permissions, roleKeys, now }: LoginAsAdminOptions = {},
): Promise<SignedInAdmin> {
  const admin = await createAdminUser(database, {
    ...(permissions === undefined ? {} : { permissions }),
    ...(roleKeys === undefined ? {} : { roleKeys }),
  });
  const session = await createAdminSession(database, admin.id, now === undefined ? {} : { now });
  return {
    adminUserId: admin.id,
    email: admin.email,
    sessionId: session.id,
    token: session.token,
    cookies: { [ADMIN_COOKIE]: session.token },
    writeHeaders: adminWriteHeaders(session.token),
  };
}
