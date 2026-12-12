'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { FormSection } from '@/components/form';
import { GameBuildUpload } from '@/components/upload/game-build-upload';
import { useCan } from '@/hooks/use-can';

import { gameKeys } from '../api/games.queries';

import { useGameEditor } from './game-editor-shell';

/*
 * `/games/[gameId]/builds`: the active build's version and the build upload (P2-AD-16). P2-AD-17 and
 * P2-AD-18 add the status panel and the history below them.
 */

/** Why the upload is not offered, or `null` when it is. */
function uploadUnavailableReason(
  inBin: boolean,
  external: boolean,
  mayUpload: boolean,
): string | null {
  if (inBin) {
    return 'This game is in the bin, so no build can be uploaded. Restore it first.';
  }
  if (external) {
    return 'This game plays from an external address, so it has no builds to upload.';
  }
  if (!mayUpload) {
    return 'Uploading a build needs the Upload builds permission.';
  }
  return null;
}

export function GameBuildsTab(): JSX.Element {
  const { game } = useGameEditor();
  const queryClient = useQueryClient();
  const mayUpload = useCan('builds.upload');
  const unavailable = uploadUnavailableReason(
    game.deletedAt !== null,
    game.integrationMethod === 'EXTERNAL_URL',
    mayUpload,
  );

  function refreshGame(): void {
    void queryClient.invalidateQueries({ queryKey: gameKeys.detail(game.id) });
  }

  return (
    <FormSection
      title="Builds"
      description="The uploaded versions of the game. Each upload becomes a new version, checked before it can go live."
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
        <dt className="text-mute">Active build</dt>
        <dd>
          {game.activeBuild === null ? (
            <span className="text-mute">None yet</span>
          ) : (
            `Version ${String(game.activeBuild.versionNumber)}`
          )}
        </dd>
      </dl>
      {unavailable === null ? (
        <GameBuildUpload gameId={game.id} onUploaded={refreshGame} />
      ) : (
        <p className="text-body-sm text-mute">{unavailable}</p>
      )}
    </FormSection>
  );
}
