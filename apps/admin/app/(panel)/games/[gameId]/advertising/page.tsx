import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameAdvertisingTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Advertising' };

/** `/games/[gameId]/advertising`. */
export default async function GameAdvertisingPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameAdvertisingTab />;
}
