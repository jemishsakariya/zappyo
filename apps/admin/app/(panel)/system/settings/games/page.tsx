import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { GamesSettingsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Games settings' };

/** `/system/settings/games`. */
export default async function GamesSettingsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Games' }]} />
      <GamesSettingsScreen />
    </>
  );
}
