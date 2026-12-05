import type { JSX } from 'react';

import { WelcomeScreen } from '@/features/dashboard';
import { requireAdminSession } from '@/services/session.server';

/**
 * `/`: where every admin lands after signing in. In Phase 1 it holds only the greeting and the shortcuts
 * the admin's permissions allow, so every signed-in admin may open it; the numbers that come later need
 * `dashboard.view` (kyp/adminpanel/screens.md).
 */
export default async function DashboardPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return <WelcomeScreen session={session} />;
}
