'use client';

import { PaginationQuerySchema, type AdminBuildSummary } from '@zappyo/validation';
import { History } from 'lucide-react';
import type { JSX } from 'react';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useActivateBuild, useBuildHistory, useDeleteBuild } from '../api/builds.queries';
import {
  activateConfirm,
  activatedMessage,
  canBeActivated,
  canBeDeleted,
  deleteConfirm,
  type ShownActiveBuild,
} from '../lib/build-actions';
import { isPreviewable } from '../lib/build-preview';

import { BUILD_HISTORY_COLUMNS } from './build-history.columns';

/*
 * The version history on the Builds tab (kyp/adminpanel/game-management-flow.md Step 8): every build,
 * newest first, with its status, size, who uploaded it and when, and the Active tag on the live one. The
 * page is in the URL; it follows new uploads and builds on their way without a refresh. A ready version
 * with its files can be previewed by an admin with `games.preview` (P2-AD-19), made live (Steps 9 and 10:
 * a newer version or a rollback) with `builds.activate`, and have its files deleted (Step 11) with
 * `builds.delete` (P2-AD-20).
 */

export type BuildHistoryTableProps = {
  gameId: string;
  /** The game's title, for the confirm dialogs. */
  gameTitle: string;
  /** The live build as the screen shows it; an older version's Activate is a rollback. */
  activeBuild: ShownActiveBuild;
  /** Whether the admin may preview builds (`games.preview`). */
  canPreview: boolean;
  /** Whether the admin may make a build live (`builds.activate`). */
  canActivate: boolean;
  /** Whether the admin may delete builds (`builds.delete`). */
  canDelete: boolean;
  /** Called after a build was made live, so the game's own view of it is read again. */
  onActiveBuildChanged?: () => void;
};

export function BuildHistoryTable({
  gameId,
  gameTitle,
  activeBuild,
  canPreview,
  canActivate,
  canDelete,
  onActiveBuildChanged,
}: BuildHistoryTableProps): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useBuildHistory(gameId, state.params);
  const activate = useActivateBuild(gameId);
  const remove = useDeleteBuild(gameId);

  function versionOf(buildId: string): number | null {
    return query.data?.data.find((build) => build.id === buildId)?.versionNumber ?? null;
  }

  async function makeLive(build: AdminBuildSummary): Promise<void> {
    const result = await activate.mutateAsync(build.id);
    toast.success(activatedMessage(build, result, activeBuild, versionOf));
    onActiveBuildChanged?.();
  }

  async function deleteFiles(build: AdminBuildSummary): Promise<void> {
    await remove.mutateAsync(build.id);
    toast.success(`The files of version ${String(build.versionNumber)} are deleted.`);
  }

  function rowActions(build: AdminBuildSummary): RowAction[] {
    const actions: RowAction[] = [{ label: 'Open', href: routes.gameBuild(gameId, build.id) }];
    if (canPreview && isPreviewable(build)) {
      actions.push({
        label: 'Preview',
        href: routes.gameBuildPreview(gameId, build.id),
        fullPageLoad: true,
      });
    }
    if (canActivate && canBeActivated(build)) {
      actions.push({
        label: 'Activate',
        confirm: activateConfirm(gameTitle, build, activeBuild),
        onSelect: () => makeLive(build),
      });
    }
    if (canDelete && canBeDeleted(build)) {
      actions.push({
        label: 'Delete',
        destructive: true,
        confirm: deleteConfirm(build),
        onSelect: () => deleteFiles(build),
      });
    }
    return actions;
  }

  return (
    <DataTable
      label="Version history"
      subject="the version history"
      columns={BUILD_HISTORY_COLUMNS}
      query={query}
      state={state}
      getRowId={(build) => build.id}
      getRowLabel={(build) => `Version ${String(build.versionNumber)}`}
      rowActions={rowActions}
      emptyIcon={<History />}
      emptyTitle="No versions yet"
      emptyHint="Each uploaded build becomes a version here, newest first."
    />
  );
}
