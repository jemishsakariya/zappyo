import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { GamesBinScreen } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Bin' };

/** `/games/trash`: the games in the bin, with Restore and Delete forever. */
export default async function GamesBinPage(): Promise<JSX.Element> {
  await requirePermission('games.delete');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Bin' }]} />
      <GamesBinScreen />
    </>
  );
}
