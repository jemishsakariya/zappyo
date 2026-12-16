import type { InboxCounts, PermissionKey } from '@zappyo/validation';

import { can } from '@/lib/permissions';

/*
 * What the counts of `GET /v1/admin/inbox-counts` need on the server and in the browser alike (P6-AD-08):
 * no React here, so the dashboard page, a server component, can ask whether to show "Waiting for you".
 */

/** The permissions of the three counted lists: without any of them there is nothing to ask for. */
const COUNTED_LISTS: readonly PermissionKey[] = [
  'submissions.view',
  'contact.manage',
  'reports.manage',
];

/** Cache keys of the counts (kyp/adminpanel/conventions.md section 1). */
export const inboxCountKeys = {
  all: ['inbox-counts'] as const,
};

/** Whether the admin may open any counted list. */
export function hasCountedList(granted: readonly PermissionKey[]): boolean {
  return COUNTED_LISTS.some((permission) => can(granted, permission));
}

/** The number to show as a badge: nothing for zero, an unknown count or a count the admin may not see. */
export function badgeCount(counts: InboxCounts | undefined, key: keyof InboxCounts): number | null {
  const count = counts?.[key] ?? null;
  return count === null || count === 0 ? null : count;
}
