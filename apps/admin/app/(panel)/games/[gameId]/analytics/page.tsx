import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameAnalyticsTab } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Analytics' };

/** `/games/[gameId]/analytics` (P7-AD-05): needs `games.view` for the editor and `analytics.view`. */
export default async function GameAnalyticsPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}): Promise<JSX.Element> {
  await requirePermission({ allOf: ['games.view', 'analytics.view'] });
  const { gameId } = await params;
  return <GameAnalyticsTab gameId={gameId} />;
}
