/**
 * The rules of admin accounts and roles that need no database (kyp/backend/auth-and-permissions.md
 * section 10): kept apart so they are easy to read and test.
 */
import { createSlug } from '@zappyo/utilities';
import type { AdminUserStatus } from '@zappyo/validation';

/** Role keys are made from the name once, at creation, and never change. */
const ROLE_KEY_MAX_LENGTH = 50;

export function adminStatusOf(admin: {
  isActive: boolean;
  passwordHash: string | null;
}): AdminUserStatus {
  if (!admin.isActive) {
    return 'DISABLED';
  }
  return admin.passwordHash === null ? 'INVITED' : 'ACTIVE';
}

/**
 * The permissions in `wanted` that the acting admin does not hold. An admin may give, take away or manage
 * only what they hold themselves, so `admin-users.manage` alone cannot be used to gain more power.
 */
export function permissionsMissing(
  actorPermissions: readonly string[],
  wanted: Iterable<string>,
): string[] {
  const held = new Set(actorPermissions);
  return [...new Set(wanted)].filter((permission) => !held.has(permission)).sort();
}

/** What is in `after` but not `before`, and the other way round. */
export function listChanges<Item>(
  before: readonly Item[],
  after: readonly Item[],
): { added: Item[]; removed: Item[] } {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return {
    added: [...afterSet].filter((item) => !beforeSet.has(item)),
    removed: [...beforeSet].filter((item) => !afterSet.has(item)),
  };
}

/** `"Blog Editors"` → `"blog-editors"`. Empty when the name has no letters or digits. */
export function roleKeyFrom(name: string): string {
  return createSlug(name, ROLE_KEY_MAX_LENGTH);
}
