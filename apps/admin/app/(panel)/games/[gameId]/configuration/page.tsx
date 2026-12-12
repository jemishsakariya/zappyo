import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameConfigurationSummary } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Game configuration' };

/** `/games/[gameId]/configuration`. */
export default async function GameConfigurationPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameConfigurationSummary />;
}
