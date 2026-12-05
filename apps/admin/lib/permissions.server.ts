/**
 * Guard layer 3 (kyp/adminpanel/roles-and-permissions.md section 5): a page that needs a permission calls
 * `await requirePermission('…')` first. Server-only.
 */
import 'server-only';

import type { AdminCurrentSession } from '@zappyo/validation';
import { redirect } from 'next/navigation';

import { requireAdminSession } from '@/services/session.server';

import { can, type PermissionRule } from './permissions';
import { routes } from './routes';

/** The full session when it has the permission; otherwise a redirect to `/no-access`. */
export async function requirePermission(rule: PermissionRule): Promise<AdminCurrentSession> {
  const session = await requireAdminSession();
  if (!can(session.permissions, rule)) {
    redirect(routes.noAccess());
  }
  return session;
}
