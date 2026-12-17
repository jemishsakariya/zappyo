import type { JSX } from 'react';

import { hasCountedList } from '@/components/inbox-counts';
import { FullDashboard, WaitingForYou, WelcomeScreen } from '@/features/dashboard';
import { can } from '@/lib/permissions';
import { requireAdminSession } from '@/services/session.server';

/**
 * `/`: where every admin lands after signing in, so every signed-in admin may open it. It greets the admin
 * and shows the shortcuts their permissions allow; "Waiting for you" needs one of the counted lists
 * (P6-AD-08), the dashboard's numbers `dashboard.view`, and each of their Phase 7 cards the permission of
 * its detail screen (P7-AD-02, kyp/adminpanel/screens.md).
 */
export default async function DashboardPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <WelcomeScreen
      session={session}
      waiting={hasCountedList(session.permissions) ? <WaitingForYou /> : null}
      numbers={can(session.permissions, 'dashboard.view') ? <FullDashboard /> : null}
    />
  );
}
