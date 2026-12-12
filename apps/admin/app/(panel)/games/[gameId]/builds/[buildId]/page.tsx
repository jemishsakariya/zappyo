import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameBuildDetailTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Build' };

/** `/games/[gameId]/builds/[buildId]`: one build's details, inside the game editor. */
export default async function GameBuildPage({
  params,
}: {
  params: Promise<{ gameId: string; buildId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('games.view');
  const { buildId } = await params;
  return <GameBuildDetailTab buildId={buildId} />;
}
