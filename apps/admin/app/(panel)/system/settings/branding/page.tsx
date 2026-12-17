import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { BrandingSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Branding settings' };

/** `/system/settings/branding` (P7-AD-07). */
export default async function BrandingSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Branding' }]} />
      <BrandingSettingsScreen />
    </>
  );
}
