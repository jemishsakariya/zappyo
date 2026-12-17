import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { GeneralSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'General settings' };

/** `/system/settings/general` (P7-AD-07). */
export default async function GeneralSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'General' }]} />
      <GeneralSettingsScreen />
    </>
  );
}
