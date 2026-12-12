import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewGameScreen } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New game' };

/** `/games/new`. */
export default async function NewGamePage(): Promise<JSX.Element> {
  await requirePermission('games.create');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New game' }]} />
      <NewGameScreen />
    </>
  );
}
