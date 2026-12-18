'use client';

import type { FrameHosting } from '@zappyo/game-adapters';
import type { JSX } from 'react';

import { DesktopRecommendedNote } from '@/components/feedback/desktop-recommended-note';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, PreviewSkeleton } from '@/components/feedback/skeletons';
import { BuildPreview } from '@/features/game-builds';

import { useRuntimeConfig } from '../api/games.queries';

import { useGameEditor } from './game-editor-shell';

/**
 * `/games/[gameId]/builds/[buildId]/preview` inside the game editor (P2-AD-19): the build played with the
 * game's own player settings. Under 768 px a note says a desktop is recommended (P8-AD-13).
 */
export function GameBuildPreviewTab({
  buildId,
  hosting,
}: {
  buildId: string;
  hosting: FrameHosting;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-4">
      <DesktopRecommendedNote />
      <PreviewWithSettings buildId={buildId} hosting={hosting} />
    </div>
  );
}

/** The preview once the game's player settings are loaded. */
function PreviewWithSettings({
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
