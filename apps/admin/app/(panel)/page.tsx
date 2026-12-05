import type { JSX } from 'react';

import { PageHeader } from '@/components/layout/page-header';
import { requireAdminSession } from '@/services/session.server';

/** `/`: a placeholder until the welcome dashboard (P1-AD-20). */
export default async function DashboardPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <PageHeader
      title={`Welcome, ${session.admin.displayName}`}
      description="The admin panel is being built."
    />
  );
}
