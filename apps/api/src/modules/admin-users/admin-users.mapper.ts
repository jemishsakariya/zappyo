/** Turns database rows into the admin API's response shapes. */
import {
  PermissionKeySchema,
  type AdminUser,
  type PermissionKey,
  type Role,
} from '@zappyo/validation';

import type { AdminUserRow } from './admin-users.repository.js';
import { adminStatusOf } from './admin-users.rules.js';
import type { RoleRow } from './roles.repository.js';

export function toAdminUser(row: AdminUserRow): AdminUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    status: adminStatusOf(row),
    isActive: row.isActive,
    isTwoFactorEnrolled: row.totpEnrolledAt !== null,
    lockedUntil: row.lockedUntil?.toISOString() ?? null,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    roles: row.roles.map(({ role }) => ({ id: role.id, key: role.key, name: role.name })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The role's permission keys. A key the code no longer knows is left out. */
export function permissionKeysOf(row: Pick<RoleRow, 'permissions'>): PermissionKey[] {
  return row.permissions.flatMap(({ permission }) => {
    const parsed = PermissionKeySchema.safeParse(permission.key);
    return parsed.success ? [parsed.data] : [];
  });
}

export function toRole(row: RoleRow): Role {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    isSystem: row.isSystem,
    permissions: permissionKeysOf(row),
    adminCount: row._count.adminUsers,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
