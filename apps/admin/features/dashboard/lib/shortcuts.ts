import type { PermissionKey } from '@zappyo/validation';
import { UserRound } from 'lucide-react';

import { NAVIGATION, visibleNavigation, type NavigationItem } from '@/lib/navigation';
import { routes } from '@/lib/routes';

/** My account: every signed-in admin may open it, so it needs no permission. */
const MY_ACCOUNT: Omit<NavigationItem, 'permission'> = {
  label: 'My account',
  href: routes.account(),
  icon: UserRound,
  description: 'Your name, password, two-factor and where you are signed in.',
};

export type Shortcut = Omit<NavigationItem, 'permission'>;

/**
 * The dashboard's shortcut cards: every sidebar section this admin may open (the same list and the same
 * permissions as the sidebar, so the two never disagree), without the dashboard itself, then My account.
 */
export function shortcutsFor(granted: readonly PermissionKey[]): Shortcut[] {
  const sections = visibleNavigation(NAVIGATION, granted)
    .flatMap((group) => group.items)
    .filter((item) => item.href !== routes.dashboard());
  return [...sections, MY_ACCOUNT];
}
