import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GamesScreen } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Games' };

/** `/games`. */
export default async function GamesPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GamesScreen />;
}
