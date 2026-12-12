import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameBasicTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Basic' };

/** `/games/[gameId]/basic`. */
export default async function GameBasicPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameBasicTab />;
}
