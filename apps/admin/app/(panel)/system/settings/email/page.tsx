import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EmailSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Email settings' };

/** `/system/settings/email` (P6-AD-10). */
export default async function EmailSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Email' }]} />
      <EmailSettingsScreen />
    </>
  );
}
