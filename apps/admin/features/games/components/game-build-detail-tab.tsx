'use client';

import type { JSX } from 'react';

import { BuildDetail } from '@/features/game-builds';
import { useCan } from '@/hooks/use-can';

import { useGameEditor } from './game-editor-shell';

/** `/games/[gameId]/builds/[buildId]` inside the game editor: one build's details (P2-AD-17). */
export function GameBuildDetailTab({ buildId }: { buildId: string }): JSX.Element {
  const { game } = useGameEditor();
  const mayUpload = useCan('builds.upload');
  const mayPreview = useCan('games.preview');
  return (
    <BuildDetail
      gameId={game.id}
      buildId={buildId}
      canChange={game.deletedAt === null && mayUpload}
      canPreview={mayPreview}
    />
  );
}
