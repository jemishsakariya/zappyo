import {
  AdminUserSchema,
  RoleSchema,
  type AdminUser,
  type CreateAdminUserBody,
  type ListAdminUsersQuery,
  type PaginationQuery,
  type Role,
  type UpdateAdminUserBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin account routes (kyp/backend/api-design.md, admin-users). No React here: the
 * hooks that cache them are in admin-users.queries.ts.
 */

function signalOption(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}

function pathOf(adminUserId: string, action?: AdminUserAction): string {
  const base = `/admin-users/${encodeURIComponent(adminUserId)}`;
  return action === undefined ? base : `${base}/${action}`;
}

/** `GET /admin-users`: a page of admin accounts, searched and filtered. */
export function listAdminUsers(
  params: ListAdminUsersQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminUser>> {
  return apiClient.list('/admin-users', AdminUserSchema, {
    query: params,
    ...signalOption(signal),
  });
}

/** `GET /admin-users/:adminUserId`. */
export function getAdminUser(adminUserId: string, signal?: AbortSignal): Promise<AdminUser> {
  return apiClient.get(pathOf(adminUserId), AdminUserSchema, signalOption(signal));
}

/** `POST /admin-users`: creates the account and emails the invite link. */
export function createAdminUser(body: CreateAdminUserBody): Promise<AdminUser> {
  return apiClient.send('POST', '/admin-users', AdminUserSchema, { body });
}

/** `PATCH /admin-users/:adminUserId`: name and roles, with the `updatedAt` the form loaded. */
export function updateAdminUser(
  adminUserId: string,
  body: UpdateAdminUserBody,
): Promise<AdminUser> {
  return apiClient.send('PATCH', pathOf(adminUserId), AdminUserSchema, { body });
}

/** The one-click actions on an account; each answers with the account as it is now. */
export type AdminUserAction =
  'disable' | 'enable' | 'reset-totp' | 'end-sessions' | 'send-password-reset' | 'resend-invite';

/** `POST /admin-users/:adminUserId/<action>`. */
export function runAdminUserAction(
  adminUserId: string,
  action: AdminUserAction,
): Promise<AdminUser> {
  return apiClient.send('POST', pathOf(adminUserId, action), AdminUserSchema);
}

/** `GET /roles`: a page of roles (the role picker asks for the largest page). */
export function listRoles(
  params: PaginationQuery,
  signal?: AbortSignal,
): Promise<ListResult<Role>> {
  return apiClient.list('/roles', RoleSchema, { query: params, ...signalOption(signal) });
}
