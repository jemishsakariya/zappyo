import { SUPER_ADMIN_ROLE_KEY, type Role } from '@zappyo/validation';

import type { ConfirmSpec } from '@/components/data-table';

/** The Super Admin role always holds every permission and cannot be changed (the API refuses). */
export function isLockedRole(role: Role): boolean {
  return role.key === SUPER_ADMIN_ROLE_KEY;
}

function holdersText(count: number): string {
  return count === 1 ? 'One admin holds it.' : `${String(count)} admins hold it.`;
}

/** The question before deleting a custom role. Built-in roles cannot be deleted at all. */
export function deleteRoleQuestion(role: Role): ConfirmSpec {
  return {
    title: `Delete the role '${role.name}'?`,
    description:
      role.adminCount === 0
        ? 'Nobody holds it. It is removed for good.'
        : `${holdersText(role.adminCount)} Take it away from them first, or the delete is refused.`,
    confirmLabel: 'Delete role',
    tone: 'danger',
  };
}
