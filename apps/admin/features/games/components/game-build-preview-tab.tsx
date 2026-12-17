'use client';

import type { FrameHosting } from '@zappyo/game-adapters';
import type { JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, PreviewSkeleton } from '@/components/feedback/skeletons';
import { BuildPreview } from '@/features/game-builds';

import { useRuntimeConfig } from '../api/games.queries';

import { useGameEditor } from './game-editor-shell';

/**
 * `/games/[gameId]/builds/[buildId]/preview` inside the game editor (P2-AD-19): the build played with the
 * game's own player settings.
 */
export function GameBuildPreviewTab({
  buildId,
  hosting,
}: {
  buildId: string;
  hosting: FrameHosting;
}): JSX.Element {
  const { game } = useGameEditor();
  const runtime = useRuntimeConfig(game.id);
  if (runtime.isError) {
    return (
      <LoadErrorState
        subject="the game’s player settings"
        error={runtime.error}
        onRetry={() => void runtime.refetch()}
      />
    );
  }
  if (runtime.data === undefined) {
    return (
      <LoadingRegion label="Loading the player settings">
        <PreviewSkeleton />
      </LoadingRegion>
    );
  }
  return <BuildPreview game={game} runtime={runtime.data} buildId={buildId} hosting={hosting} />;
}
