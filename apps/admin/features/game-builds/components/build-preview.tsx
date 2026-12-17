'use client';

import type { FrameHosting } from '@zappyo/game-adapters';
import { formatDate } from '@zappyo/utilities';
import type { AdminBuild, AdminGame, RuntimeConfig } from '@zappyo/validation';
import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, PreviewSkeleton } from '@/components/feedback/skeletons';
import { useFullPageLoad } from '@/hooks/use-full-page-load';
import { routes } from '@/lib/routes';

import { useBuild, usePreviewAddress } from '../api/builds.queries';
import { toPreviewGame } from '../lib/build-preview';

import { GamePreviewFrame } from './game-preview-frame';

/*
 * `/games/[gameId]/builds/[buildId]/preview` (kyp/adminpanel/game-management-flow.md Step 4): a build that
 * is not published, played in the shared player from a short-lived private address on the game domain
 * (kyp/adminpanel/security.md section 8). The address is renewed before it ends.
 */

export type BuildPreviewProps = {
  game: AdminGame;
  /** The game's player settings, used as the website will use them. */
  runtime: RuntimeConfig;
  buildId: string;
  /** Where hosted games live, from the server's configuration; `siteOrigin` is the panel's own. */
  hosting: FrameHosting;
};

function Notice({ children }: { children: ReactNode }): JSX.Element {
  return (
    <p role="status" className="text-body-sm text-mute">
      {children}
    </p>
  );
}

/** Why this build has no preview. */
function notPreviewableText(build: AdminBuild): string {
  if (build.filesDeletedAt !== null) {
    return 'The files of this version were deleted, so it cannot be previewed.';
  }
  if (build.status === 'READY') {
    return 'This version has no start file, so it cannot be previewed.';
  }
  return 'Only a ready version can be previewed. Open its details to see where it is.';
}

function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

export function BuildPreview({ game, runtime, buildId, hosting }: BuildPreviewProps): JSX.Element {
  const isFullLoad = useFullPageLoad();
  const buildQuery = useBuild(game.id, buildId);
  const build = buildQuery.data;
  const previewGame = build === undefined ? null : toPreviewGame(game, runtime, build);
  const address = usePreviewAddress(game.id, buildId, previewGame !== null);

  function body(): JSX.Element {
    if (buildQuery.isError) {
      return (
        <LoadErrorState
          subject="this build"
          error={buildQuery.error}
          onRetry={() => void buildQuery.refetch()}
        />
      );
    }
    if (build === undefined) {
      return (
        <LoadingRegion label="Loading the build">
          <PreviewSkeleton />
        </LoadingRegion>
      );
    }
    if (previewGame === null) {
      return <Notice>{notPreviewableText(build)}</Notice>;
    }
    if (address.data === undefined) {
      return address.isError ? (
        <LoadErrorState
          subject="the preview address"
          error={address.error}
          onRetry={() => void address.refetch()}
        />
      ) : (
        <Notice>Getting a private address…</Notice>
      );
    }
    if (!isFullLoad) {
      return <Notice>Opening the preview…</Notice>;
    }
    return (
      <div className="flex flex-col gap-3">
        {address.isError ? (
          <p role="alert" className="text-body-sm text-danger">
            The private address could not be renewed. The game keeps running until{' '}
            {timeText(address.data.expiresAt)}; reload the page to get a new address.
          </p>
        ) : null}
        <GamePreviewFrame game={previewGame} hosting={hosting} previewSource={address.data.url} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={routes.gameBuild(game.id, buildId)}
        className="text-body-sm text-acc underline underline-offset-2"
      >
        Build details
      </Link>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-title-small text-ink">
            {build === undefined ? 'Preview' : `Preview of version ${String(build.versionNumber)}`}
          </h2>
          <span className="inline-flex h-6 items-center rounded-pill bg-warning px-2.5 text-meta font-semibold text-bg">
            Private preview
          </span>
        </div>
        <p
          role="note"
          className="flex items-start gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm"
        >
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            This is an uploaded game, not yet checked by people: treat it as untrusted. It runs on
            its own address in a locked-down frame and cannot reach the admin panel. Only admins who
            may preview games can open it, and its private address changes every 15 minutes.
          </span>
        </p>
      </div>
      {body()}
    </div>
  );
}
