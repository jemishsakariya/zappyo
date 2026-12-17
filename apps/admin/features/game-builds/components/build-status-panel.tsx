'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { AdminBuild } from '@zappyo/validation';
import { Check, CircleX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type JSX } from 'react';

import { Button, Skeleton, buttonVariants, cn } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { StatusBadge } from '@/components/status-badge';
import { formatFileSize } from '@/lib/format';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';
import { routes } from '@/lib/routes';

import {
  buildKeys,
  useBuild,
  useCancelBuild,
  useRetryBuild,
  useSetEntryPointAndRetry,
} from '../api/builds.queries';
import { isPreviewable } from '../lib/build-preview';
import {
  BUILD_STEPS,
  canRetry,
  FAILURE_ADVICE,
  isFinalStatus,
  stepOf,
  workingText,
} from '../lib/build-status';

/*
 * The status of one build (kyp/adminpanel/game-management-flow.md Step 3): the steps it has passed, what it
 * is doing now with its progress, and once it ends a card for `READY`, `FAILED` or `REJECTED` with what
 * to do next. It reads the build every two seconds until the status is final (`useBuild`).
 */

export type BuildStatusPanelProps = {
  gameId: string;
  buildId: string;
  /** Whether the admin may retry or set the start file (`builds.upload`, the game not in the bin). */
  canChange: boolean;
  /** Called once when the build reaches a final status while the panel shows it. */
  onFinished?: (build: AdminBuild) => void;
  /** Where "Show log" goes: the build's page, or `null` on that page itself. */
  detailsHref: string | null;
  /** The level of the "Version N" heading: 3 inside the Builds section, 2 as the build page's first part. */
  headingLevel?: 2 | 3;
  /** Whether the admin may preview builds (`games.preview`): a Preview link on a ready build's card. */
  canPreview?: boolean;
};

export function BuildStatusPanel({
  gameId,
  buildId,
  canChange,
  onFinished,
  detailsHref,
  headingLevel = 3,
  canPreview = false,
}: BuildStatusPanelProps): JSX.Element {
  const query = useBuild(gameId, buildId);
  const queryClient = useQueryClient();
  const seen = useRef<AdminBuild['status'] | null>(null);
  const build = query.data;

  // A build that ends while the admin watches refreshes the history and tells the screen once.
  useEffect(() => {
    if (build === undefined) {
      return;
    }
    const before = seen.current;
    seen.current = build.status;
    if (before !== null && !isFinalStatus(before) && isFinalStatus(build.status)) {
      void queryClient.invalidateQueries({ queryKey: buildKeys.list(gameId) });
      onFinished?.(build);
    }
  }, [build, gameId, onFinished, queryClient]);

  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  if (query.isError) {
    return (
      <LoadErrorState
        subject="this build"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (build === undefined) {
    return (
      <LoadingRegion label="Loading the build">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-16 w-full rounded-md" />
      </LoadingRegion>
    );
  }
  return (
    <section
      aria-label={`Version ${String(build.versionNumber)}`}
      className="flex flex-col gap-4 rounded-md border border-line bg-surf p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Heading className="text-body font-semibold text-ink">
          Version {build.versionNumber}
        </Heading>
        <StatusBadge kind="build" status={build.status} />
      </div>
      <BuildSteps build={build} />
      <StatusLine build={build} />
      {isFinalStatus(build.status) ? (
        <FinalCard
          build={build}
          gameId={gameId}
          canChange={canChange}
          canPreview={canPreview}
          detailsHref={detailsHref}
        />
      ) : (
        <Working build={build} gameId={gameId} canChange={canChange} />
      )}
    </section>
  );
}

/** The sentence that says where the build is, for every status. */
function statusSentence(build: AdminBuild): string {
  if (build.status === 'READY') {
    return 'This version is ready.';
  }
  if (build.status === 'REJECTED') {
    return 'This build failed a security check and cannot be used.';
  }
  if (build.status === 'FAILED') {
    return 'This build could not be processed.';
  }
  return `${workingText(build.status, build.processingStage)}${
    build.isCancelRequested ? ' Stopping, as asked.' : ''
  }`;
}

/** The colour of that sentence. */
function sentenceTone(status: AdminBuild['status']): string {
  if (status === 'READY') {
    return 'text-success';
  }
  if (status === 'REJECTED' || status === 'FAILED') {
    return 'font-semibold text-danger';
  }
  return 'text-ink';
}

/**
 * Where the build is, in one live region that stays in the page from the first status to the last, so a
 * screen reader announces each change, the end included, without a click (ui-ux.md section 13). A region
 * swapped for another would not be announced.
 */
function StatusLine({ build }: { build: AdminBuild }): JSX.Element {
  return (
    <p role="status" className={cn('text-body-sm', sentenceTone(build.status))}>
      {statusSentence(build)}
    </p>
  );
}

/** The five steps, those passed ticked, the current one marked, a failed one crossed. */
function BuildSteps({ build }: { build: AdminBuild }): JSX.Element {
  const reached = stepOf(build.status, build.processingStage);
  const stopped = build.status === 'FAILED' || build.status === 'REJECTED';
  return (
    <ol aria-label="Build steps" className="flex flex-wrap gap-x-4 gap-y-2 text-meta">
      {BUILD_STEPS.map((step, index) => {
        const done = index < reached || (index === reached && build.status === 'READY');
        const failedHere = stopped && index === reached;
        const current = index === reached && !done;
        return (
          <li
            key={step}
            aria-current={current ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1.5',
              done && 'text-success',
              failedHere && 'font-semibold text-danger',
              current && !failedHere && 'font-semibold text-ink',
              !done && !current && 'text-mute',
            )}
          >
            {done ? <Check aria-hidden className="size-3.5" /> : null}
            {failedHere ? <CircleX aria-hidden className="size-3.5" /> : null}
            {step}
            {done ? <span className="sr-only"> (done)</span> : null}
            {failedHere ? <span className="sr-only"> (stopped here)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** A build still on its way: the progress the worker reports, and Stop processing. */
function Working({
  build,
  gameId,
  canChange,
}: {
  build: AdminBuild;
  gameId: string;
  canChange: boolean;
}): JSX.Element {
  const showsProgress = build.status === 'SCANNING' || build.status === 'PROCESSING';
  // An upload still on its way is stopped from the upload itself; a stop already asked waits for the worker.
  const canStop = canChange && build.status !== 'UPLOADING' && !build.isCancelRequested;
  return (
    <div className="flex flex-col gap-2">
      {showsProgress ? (
        <div
          role="progressbar"
          aria-label={`Processing version ${String(build.versionNumber)}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={build.progressPercent}
          className="h-2 overflow-hidden rounded-pill bg-surf2"
        >
          <div
            className="h-full bg-acc-fill transition-[width]"
            style={{ width: `${String(build.progressPercent)}%` }}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-meta text-mute">
          You can leave this page: the build is processed in the background.
        </p>
        {canStop ? <StopButton build={build} gameId={gameId} /> : null}
      </div>
    </div>
  );
}

/** Stop processing: no confirm, as a stopped build can be retried. */
function StopButton({ build, gameId }: { build: AdminBuild; gameId: string }): JSX.Element {
  const stop = useCancelBuild(gameId);
  return (
    <Button
      type="button"
      size="sm"
      variant="soft"
      disabled={stop.isPending}
      onClick={() => {
        stop.mutate(build.id, {
          onError: (error) => {
            toast.error(error, 'The build could not be stopped.');
          },
        });
      }}
    >
      {stop.isPending ? 'Stopping…' : 'Stop processing'}
    </Button>
  );
}

/** The engine a build plays with: the one chosen by hand, else the detected one. */
function engineText(build: AdminBuild): string {
  if (build.gameTypeOverride !== null) {
    return `${GAME_TYPE_LABELS[build.gameTypeOverride]} (chosen by hand)`;
  }
  return build.detectedGameType === null
    ? 'Unknown — treated as HTML5'
    : GAME_TYPE_LABELS[build.detectedGameType];
}

function FinalCard({
  build,
  gameId,
  canChange,
  canPreview,
  detailsHref,
}: {
  build: AdminBuild;
  gameId: string;
  canChange: boolean;
  canPreview: boolean;
  detailsHref: string | null;
}): JSX.Element {
  if (build.status === 'READY') {
    return (
      <div className="flex flex-col gap-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-body-sm">
          <dt className="text-mute">Engine</dt>
          <dd>{engineText(build)}</dd>
          <dt className="text-mute">Start file</dt>
          <dd className="font-mono break-all">{build.entryPoint ?? 'None'}</dd>
          <dt className="text-mute">Files</dt>
          <dd>{build.fileCount === null ? '—' : build.fileCount.toLocaleString('en')}</dd>
          <dt className="text-mute">Size</dt>
          <dd>{build.totalSizeBytes === null ? '—' : formatFileSize(build.totalSizeBytes)}</dd>
        </dl>
        <div className="flex flex-wrap items-center gap-4">
          {canPreview && isPreviewable(build) ? (
            // A full page load: the preview page's security policy is the only one that allows the frame.
            <a
              href={routes.gameBuildPreview(gameId, build.id)}
              className={buttonVariants({ size: 'sm', variant: 'solid' })}
            >
              Preview
            </a>
          ) : null}
          {detailsHref === null ? null : (
            <Link href={detailsHref} className="text-body-sm text-acc underline underline-offset-2">
              View the build’s details
            </Link>
          )}
        </div>
      </div>
    );
  }
  const rejected = build.status === 'REJECTED';
  const advice = build.errorCode === null ? null : FAILURE_ADVICE[build.errorCode];
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-md border p-3',
        rejected ? 'border-danger bg-danger text-bg' : 'border-danger bg-surf',
      )}
    >
      {advice === null ? null : <p className="text-body-sm">{advice}</p>}
      {build.errorMessage === null ? null : (
        <p className="text-body-sm">
          <span className="font-semibold">Reason:</span> {build.errorMessage}
        </p>
      )}
      {canChange && build.errorCode === 'ENTRY_POINT_NOT_FOUND' && build.status === 'FAILED' ? (
        <EntryPointForm build={build} gameId={gameId} />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {canChange &&
        canRetry(build.status, build.errorCode) &&
        build.errorCode !== 'ENTRY_POINT_NOT_FOUND' ? (
          <RetryButton build={build} gameId={gameId} />
        ) : null}
        {detailsHref === null ? null : (
          <Link
            href={`${detailsHref}#build-log`}
            className={cn(
              'text-body-sm underline underline-offset-2',
              rejected ? 'text-bg' : 'text-acc',
            )}
          >
            Show log
          </Link>
        )}
        {canChange && (rejected || !canRetry(build.status, build.errorCode)) ? (
          <Link
            href={`${routes.gameTab(gameId, 'builds')}#build-upload`}
            className={cn(
              'text-body-sm underline underline-offset-2',
              rejected ? 'text-bg' : 'text-acc',
            )}
          >
            Upload a different build
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function RetryButton({ build, gameId }: { build: AdminBuild; gameId: string }): JSX.Element {
  const retry = useRetryBuild(gameId);
  return (
    <Button
      type="button"
      size="sm"
      variant="solid"
      disabled={retry.isPending}
      onClick={() => {
        retry.mutate(build.id, {
          onError: (error) => {
            toast.error(error, 'The build could not be retried.');
          },
        });
      }}
    >
      {retry.isPending ? 'Retrying…' : 'Retry'}
    </Button>
  );
}

/** "No HTML entry file found": choose the start file among the HTML files found, then retry. */
function EntryPointForm({ build, gameId }: { build: AdminBuild; gameId: string }): JSX.Element {
  const id = useId();
  const candidates = build.detectionDetails?.entryPointCandidates ?? [];
  const [chosen, setChosen] = useState(candidates[0] ?? '');
  const setAndRetry = useSetEntryPointAndRetry(gameId);
  if (candidates.length === 0) {
    return (
      <p className="text-body-sm">
        This build has no HTML file to start from. Upload a build that has one.
      </p>
    );
  }
  return (
    <form
      aria-label="Set the start file"
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setAndRetry.mutate(
          { build, entryPoint: chosen },
          {
            onError: (error) => {
              toast.error(error, 'The start file could not be set.');
            },
          },
        );
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-start`} className="text-meta font-semibold">
          Start file
        </label>
        <select
          id={`${id}-start`}
          value={chosen}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
          className="h-9 rounded-sm border border-line bg-bg px-2 font-mono text-body-sm text-ink"
        >
          {candidates.map((candidate) => (
            <option key={candidate} value={candidate}>
              {candidate}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" variant="solid" disabled={setAndRetry.isPending}>
        {setAndRetry.isPending ? 'Retrying…' : 'Set start file and retry'}
      </Button>
    </form>
  );
}
