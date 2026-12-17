import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { AnalyticsSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Analytics settings' };

/** `/system/settings/analytics` (P7-AD-07). */
export default async function AnalyticsSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Analytics' }]} />
      <AnalyticsSettingsScreen />
    </>
  );
}
