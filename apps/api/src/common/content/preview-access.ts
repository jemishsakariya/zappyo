/**
 * Whether the admin a content preview token names may still preview (P4-BE-07): a token outlives nothing — an
 * admin who was turned off, deleted or lost the permission since it was issued gets no draft.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PermissionKey } from '@zappyo/validation';

export async function adminMayStillPreview(
  database: DatabaseClient,
  adminUserId: string,
  permission: PermissionKey,
): Promise<boolean> {
  const count = await database.adminUser.count({
    where: {
      id: adminUserId,
      isActive: true,
      deletedAt: null,
      roles: { some: { role: { permissions: { some: { permission: { key: permission } } } } } },
    },
  });
  return count === 1;
}
