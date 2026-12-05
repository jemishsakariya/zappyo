import type { JSX } from 'react';

import { requireAdminSession } from '@/services/session.server';

/** `/`: a placeholder until the welcome dashboard (P1-AD-20). */
export default async function DashboardPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-title-section">Welcome, {session.admin.displayName}</h1>
      <p className="text-body-sm text-mute">The admin panel is being built.</p>
    </div>
  );
}
