import { PERMISSIONS, type PermissionKey } from '@zappyo/validation';

export type PermissionEntry = { key: PermissionKey; description: string };

/** One area of the matrix: "Games" with its permissions. */
export type PermissionGroup = { name: string; permissions: PermissionEntry[] };

/**
 * The shared permission list (packages/validation) grouped by area, in the order the list gives them. The
 * matrix is built from this, so a new permission shows up without changing the panel.
 */
export function permissionGroups(): PermissionGroup[] {
  const groups: PermissionGroup[] = [];
  for (const { key, group, description } of PERMISSIONS) {
    let target = groups.find((candidate) => candidate.name === group);
    if (target === undefined) {
      target = { name: group, permissions: [] };
      groups.push(target);
    }
    target.permissions.push({ key, description });
  }
  return groups;
}

/**
 * The permissions this admin may not put into a role or take out of one: those they do not hold
 * themselves (the API refuses them with `403 FORBIDDEN`).
 */
export function lockedPermissions(held: readonly PermissionKey[]): Set<PermissionKey> {
  const holds = new Set(held);
  return new Set(PERMISSIONS.map(({ key }) => key).filter((key) => !holds.has(key)));
}
