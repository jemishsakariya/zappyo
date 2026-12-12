import type { JSX, ReactNode } from 'react';

import { GameEditorShell } from '@/features/games';
import { requirePermission } from '@/lib/permissions.server';

/** `/games/[gameId]/…`: the game editor's header and tab bar around the open tab. */
export default async function GameEditorLayout({
  params,
  children,
}: {
  params: Promise<{ gameId: string }>;
  children: ReactNode;
}): Promise<JSX.Element> {
  await requirePermission('games.view');
  const { gameId } = await params;
  return <GameEditorShell gameId={gameId}>{children}</GameEditorShell>;
}
