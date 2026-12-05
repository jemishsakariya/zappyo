/**
 * Test-data factory for roles (kyp/backend/testing.md section 2). Rows are valid with sensible defaults;
 * a test passes only what it cares about.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseClient } from '@zappyo/database';
import type { PermissionKey } from '@zappyo/validation';

export interface CreateRoleOptions {
  key?: string;
  name?: string;
  permissions?: readonly PermissionKey[];
  isSystem?: boolean;
}

export interface CreatedRole {
  id: string;
  key: string;
}

export async function createRole(
  database: DatabaseClient,
  {
    key = `role-${randomUUID().slice(0, 8)}`,
    name,
    permissions = [],
    isSystem = false,
  }: CreateRoleOptions = {},
): Promise<CreatedRole> {
  return database.role.create({
    data: {
      key,
      name: name ?? `Test role ${key}`,
      isSystem,
      permissions: {
        create: permissions.map((permissionKey) => ({
          permission: { connect: { key: permissionKey } },
        })),
      },
    },
    select: { id: true, key: true },
  });
}
