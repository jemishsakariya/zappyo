'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { FormSection } from '@/components/form';
import { GameBuildUpload } from '@/components/upload/game-build-upload';
import {
  BuildHistoryTable,
  BuildStatusPanel,
  buildKeys,
  useNewestBuild,
} from '@/features/game-builds';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { gameKeys } from '../api/games.queries';

import { useGameEditor } from './game-editor-shell';

/*
 * `/games/[gameId]/builds`: the active build's version, the build upload (P2-AD-16) and the status panel of
 * the newest build (P2-AD-17), then the version history (P2-AD-18) with preview (P2-AD-19), activate and
 * delete (P2-AD-20).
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
  const mayPreview = useCan('games.preview');
  const mayActivate = useCan('builds.activate');
  const mayDelete = useCan('builds.delete');
  const mayChangeLimits = useCan('settings.manage');
  // A game in the bin keeps its builds as they are until it is restored.
  const inBin = game.deletedAt !== null;
  const unavailable = uploadUnavailableReason(
    inBin,
    game.integrationMethod === 'EXTERNAL_URL',
    mayUpload,
  );

  const newest = useNewestBuild(game.id).data ?? null;
  // A new upload on a live game does not touch the version players get (Step 8 of the flow).
  const isLive = game.status === 'PUBLISHED' && game.activeBuild !== null;

  function refreshGame(): void {
    void queryClient.invalidateQueries({ queryKey: gameKeys.detail(game.id) });
  }

  /** A finished upload is the newest build: the panel follows it. */
  function showUploaded(): void {
    refreshGame();
    void queryClient.invalidateQueries({ queryKey: buildKeys.list(game.id) });
  }

  return (
    <div className="flex flex-col gap-6">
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
        {newest === null ? null : (
          <BuildStatusPanel
            key={newest.id}
            gameId={game.id}
            buildId={newest.id}
            canChange={unavailable === null}
            onFinished={refreshGame}
            detailsHref={routes.gameBuild(game.id, newest.id)}
            canPreview={mayPreview}
          />
        )}
        <div id="build-upload">
          {unavailable === null ? (
            <div className="flex flex-col gap-3">
              {isLive ? (
                <p className="text-body-sm text-mute">
                  The live version keeps running while a new one is uploaded and processed.
                </p>
              ) : null}
              <GameBuildUpload
                gameId={game.id}
                onUploaded={showUploaded}
                limitsSettingsHref={mayChangeLimits ? routes.settingsGroup('uploads') : null}
              />
            </div>
          ) : (
            <p className="text-body-sm text-mute">{unavailable}</p>
          )}
        </div>
      </FormSection>
      <FormSection
        title="Version history"
        description="Every build of the game, newest first. The Active tag marks the version players get."
      >
        <BuildHistoryTable
          gameId={game.id}
          gameTitle={game.title}
          activeBuild={game.activeBuild}
          canPreview={mayPreview}
          canActivate={mayActivate && !inBin}
          canDelete={mayDelete && !inBin}
          onActiveBuildChanged={refreshGame}
        />
      </FormSection>
    </div>
  );
}
