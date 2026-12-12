'use client';

import { PaginationQuerySchema, type AdminBuildSummary } from '@zappyo/validation';
import { History } from 'lucide-react';
import type { JSX } from 'react';

import { DataTable, type RowAction } from '@/components/data-table';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useBuildHistory } from '../api/builds.queries';

import { BUILD_HISTORY_COLUMNS } from './build-history.columns';

/*
 * The version history on the Builds tab (kyp/adminpanel/game-management-flow.md Step 8): every build,
 * newest first, with its status, size, who uploaded it and when, and the Active tag on the live one. The
 * page is in the URL; it follows new uploads and builds on their way without a refresh.
 */

export function BuildHistoryTable({ gameId }: { gameId: string }): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useBuildHistory(gameId, state.params);

  function rowActions(build: AdminBuildSummary): RowAction[] {
    return [{ label: 'Open', href: routes.gameBuild(gameId, build.id) }];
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
