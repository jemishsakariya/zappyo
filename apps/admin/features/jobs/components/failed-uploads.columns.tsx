import type { FailedBuild } from '@zappyo/validation';
import Link from 'next/link';

import type { DataTableColumn, RowAction } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { failureText, mayRetryFromList } from '../lib/jobs';

import { jobTimeText } from './job-time';

/** "Car Racing, version 3". */
export function buildName(build: FailedBuild): string {
  return `${build.game.title}, version ${String(build.versionNumber)}`;
}

/** The failed list's columns (P7-AD-09): the game, the version, why it failed and when. */
export function failedUploadColumns(): DataTableColumn<FailedBuild>[] {
  return [
    {
      id: 'game',
      header: 'Game',
      card: 'title',
      cell: (build) => (
        <Link
          href={routes.gameTab(build.game.id, 'builds')}
          className="font-semibold break-words text-ink hover:underline"
        >
          {build.game.title}
        </Link>
      ),
    },
    {
      id: 'version',
      header: 'Build',
      cell: (build) => (
        <Link href={routes.gameBuild(build.game.id, build.id)} className="text-acc hover:underline">
          Version {build.versionNumber}
        </Link>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      cell: (build) => <StatusBadge kind="build" status={build.status} />,
    },
    {
      id: 'reason',
      header: 'Why',
      cell: (build) => (
        <div className="flex min-w-0 flex-col">
          <span className="break-words text-ink">{failureText(build)}</span>
          {build.errorCode === null ? null : (
            <code className="text-meta break-all text-mute">{build.errorCode}</code>
          )}
        </div>
      ),
    },
    {
      id: 'updatedAt',
      header: 'Stopped',
      widthClass: 'w-48',
      hideBelow: 'lg',
      cell: (build) => <time dateTime={build.updatedAt}>{jobTimeText(build.updatedAt)}</time>,
    },
  ];
}

/**
 * A failed build's menu: open its game's builds and the build itself, and Retry for an admin with
 * `builds.upload` when trying again can help (`mayRetryFromList`).
 */
export function failedUploadActions(
  build: FailedBuild,
  { mayUpload, onRetry }: { mayUpload: boolean; onRetry: (build: FailedBuild) => Promise<void> },
): RowAction[] {
  const actions: RowAction[] = [
    { label: 'Open the build', href: routes.gameBuild(build.game.id, build.id) },
    { label: 'Open the game’s builds', href: routes.gameTab(build.game.id, 'builds') },
  ];
  if (mayUpload && mayRetryFromList(build)) {
    actions.push({
      label: 'Retry',
      onSelect: () => onRetry(build),
      confirm: {
        title: `Retry ${buildName(build)}?`,
        description:
          'The build is processed again from the uploaded file. It goes live only if the game is set to publish it.',
        confirmLabel: 'Retry build',
      },
    });
  }
  return actions;
}
