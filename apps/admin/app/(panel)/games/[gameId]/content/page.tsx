import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameContentTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Content' };

/** `/games/[gameId]/content`. */
export default async function GameContentPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameContentTab />;
}
