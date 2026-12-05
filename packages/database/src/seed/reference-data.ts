/**
 * Seeds the permission list and the built-in roles (kyp/backend/database-design.md section 15). Safe to run
 * any number of times:
 *
 * - Every permission in code is created or has its description and group brought up to date.
 * - A built-in role that does not exist yet is created with its default permissions.
 * - An existing role keeps the permissions the owner gave it, except that a permission which is new in this
 *   run is added to the built-in roles that list it, and Super Admin always holds every permission.
 * - A permission in the table that is no longer in code is reported, not deleted.
 */
import {
  defaultPermissionsOf,
  PERMISSIONS,
  SUPER_ADMIN_ROLE_KEY,
  SYSTEM_ROLES,
} from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

export interface ReferenceDataReport {
  permissionsCreated: string[];
  rolesCreated: string[];
  /** Permission keys found in the table that the code no longer defines. */
  unknownPermissions: string[];
}

export async function seedPermissionsAndRoles(
  database: DatabaseClient,
): Promise<ReferenceDataReport> {
  return runInTransaction(database, async (transaction) => {
    const existingPermissions = await transaction.permission.findMany();
    const existingByKey = new Map(
      existingPermissions.map((permission) => [permission.key, permission]),
    );
    const existingKeys = new Set(existingByKey.keys());
    const codeKeys = new Set<string>(PERMISSIONS.map((permission) => permission.key));

    // Rows are written only when something changed, so a second run leaves every row (and updated_at) alone.
    const permissionIds = new Map<string, string>();
    for (const permission of PERMISSIONS) {
      const existing = existingByKey.get(permission.key);
      const fields = { description: permission.description, groupName: permission.group };
      if (existing === undefined) {
        const created = await transaction.permission.create({
          data: { key: permission.key, ...fields },
        });
        permissionIds.set(permission.key, created.id);
        continue;
      }
      if (existing.description !== fields.description || existing.groupName !== fields.groupName) {
        await transaction.permission.update({ where: { id: existing.id }, data: fields });
      }
      permissionIds.set(permission.key, existing.id);
    }
    const permissionsCreated = PERMISSIONS.map((permission) => permission.key).filter(
      (key) => !existingKeys.has(key),
    );
    const newKeys = new Set(permissionsCreated);

    const rolesCreated: string[] = [];
    for (const role of SYSTEM_ROLES) {
      const existing = await transaction.role.findUnique({
        where: { key: role.key },
        select: { id: true, isSystem: true },
      });
      const roleRow =
        existing ??
        (await transaction.role.create({
          data: { key: role.key, name: role.name, description: role.description, isSystem: true },
          select: { id: true },
        }));
      if (existing === null) {
        rolesCreated.push(role.key);
      } else if (!existing.isSystem) {
        // A built-in role stays a system role even if someone changed the flag by hand.
        await transaction.role.update({ where: { id: roleRow.id }, data: { isSystem: true } });
      }

      const defaults = defaultPermissionsOf(role);
      const toGive =
        existing === null || role.key === SUPER_ADMIN_ROLE_KEY
          ? defaults
          : defaults.filter((key) => newKeys.has(key));
      if (toGive.length > 0) {
        await transaction.rolePermission.createMany({
          data: toGive.map((key) => ({
            roleId: roleRow.id,
            permissionId: permissionIds.get(key) ?? '',
          })),
          skipDuplicates: true,
        });
      }
    }

    return {
      permissionsCreated,
      rolesCreated,
      unknownPermissions: [...existingKeys].filter((key) => !codeKeys.has(key)).toSorted(),
    };
  });
}
