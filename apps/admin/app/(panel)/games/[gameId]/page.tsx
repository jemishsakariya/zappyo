import { redirect } from 'next/navigation';

import { firstTab } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';
import { routes } from '@/lib/routes';

/** `/games/[gameId]`: the game table's link to a game; the editor opens on its first tab. */
export default async function GamePage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}): Promise<never> {
  await requirePermission('games.view');
  const { gameId } = await params;
  redirect(routes.gameTab(gameId, firstTab()));
}
