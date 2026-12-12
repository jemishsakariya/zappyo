import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameMediaTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Media' };

/** `/games/[gameId]/media`. */
export default async function GameMediaPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameMediaTab />;
}
