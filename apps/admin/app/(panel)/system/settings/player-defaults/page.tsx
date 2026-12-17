import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PlayerDefaultsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Player defaults' };

/** `/system/settings/player-defaults` (P7-AD-07). */
export default async function PlayerDefaultsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Player defaults' }]} />
      <PlayerDefaultsScreen />
    </>
  );
}
