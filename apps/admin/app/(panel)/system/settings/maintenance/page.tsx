import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { MaintenanceSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Maintenance mode' };

/** `/system/settings/maintenance` (P7-AD-07). */
export default async function MaintenanceSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Maintenance' }]} />
      <MaintenanceSettingsScreen />
    </>
  );
}
