import type { PermissionKey } from '@zappyo/validation';

/*
 * Permission checks for the UI (kyp/adminpanel/roles-and-permissions.md). The UI hides what an admin
 * cannot do; the API decides. Permission names come from `@zappyo/validation` and are never retyped, and
 * the code never checks a role name.
 */

/** One permission, all of several, or any of several. */
export type PermissionRule =
  | PermissionKey
  | { readonly allOf: readonly PermissionKey[] }
  | { readonly anyOf: readonly PermissionKey[] };

/** True when the granted permissions satisfy the rule. */
export function can(granted: readonly PermissionKey[], rule: PermissionRule): boolean {
  if (typeof rule === 'string') {
    return granted.includes(rule);
  }
  if ('allOf' in rule) {
    return rule.allOf.every((permission) => granted.includes(permission));
  }
  return rule.anyOf.some((permission) => granted.includes(permission));
}
