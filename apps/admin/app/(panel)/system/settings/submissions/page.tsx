import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { SubmissionsSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Submissions settings' };

/** `/system/settings/submissions` (P6-AD-10). */
export default async function SubmissionsSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Submissions' }]} />
      <SubmissionsSettingsScreen />
    </>
  );
}
