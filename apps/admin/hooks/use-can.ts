'use client';

import { useAdminSession } from '@/components/providers/session-provider';
import { can, type PermissionRule } from '@/lib/permissions';

/** True when the signed-in admin may do this: `useCan('games.publish')`. For hiding, never for security. */
export function useCan(rule: PermissionRule): boolean {
  return can(useAdminSession().permissions, rule);
}
