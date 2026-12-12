import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GamePublicationTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Publication' };

/** `/games/[gameId]/publication`: the checklist for every viewer; each action asks its own permission. */
export default async function GamePublicationPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GamePublicationTab />;
}
