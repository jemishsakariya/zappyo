import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameBuildsSummary } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Builds' };

/** `/games/[gameId]/builds`. */
export default async function GameBuildsPage(): Promise<JSX.Element> {
  await requirePermission('games.view');
  return <GameBuildsSummary />;
}
