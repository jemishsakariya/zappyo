import type { JSX } from 'react';

import { DashboardNumbers, WelcomeScreen } from '@/features/dashboard';
import { can } from '@/lib/permissions';
import { requireAdminSession } from '@/services/session.server';

/**
 * `/`: where every admin lands after signing in, so every signed-in admin may open it. It greets the admin
 * and shows the shortcuts their permissions allow; the games and builds numbers need `dashboard.view`
 * (kyp/adminpanel/screens.md).
 */
export default async function DashboardPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <WelcomeScreen
      session={session}
      numbers={can(session.permissions, 'dashboard.view') ? <DashboardNumbers /> : null}
    />
  );
}
