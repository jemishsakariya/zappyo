import type {
  AdminGameReport,
  AdminGameReportListItem,
  ListGameReportsQuery,
  UpdateInboxItemBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { inboxCountKeys } from '@/components/inbox-counts';
import type { ListResult } from '@/services/api-client';

import { disableGame, getGameReport, listGameReports, updateGameReport } from './game-reports.api';

/** Cache keys of the game reports inbox (kyp/adminpanel/conventions.md section 1). */
export const gameReportKeys = {
  all: ['game-reports'] as const,
  lists: () => [...gameReportKeys.all, 'list'] as const,
  list: (params: ListGameReportsQuery) => [...gameReportKeys.lists(), params] as const,
  details: () => [...gameReportKeys.all, 'detail'] as const,
  detail: (reportId: string) => [...gameReportKeys.details(), reportId] as const,
};

/** One page of the inbox; the previous page stays on screen while the next loads. */
export function useGameReports(
  params: ListGameReportsQuery,
): UseQueryResult<ListResult<AdminGameReportListItem>> {
  return useQuery({
    queryKey: gameReportKeys.list(params),
    queryFn: ({ signal }) => listGameReports(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One report, while its drawer is open. */
export function useGameReport(reportId: string | null): UseQueryResult<AdminGameReport> {
  return useQuery({
    queryKey: gameReportKeys.detail(reportId ?? ''),
    queryFn: ({ signal }) => getGameReport(reportId ?? '', signal),
    enabled: reportId !== null,
  });
}

/** Reads a report again past the cache: after a stale save. */
export function useFetchLatestGameReport(): (reportId: string) => Promise<AdminGameReport> {
  const queryClient = useQueryClient();
  return useCallback(
    (reportId: string) =>
      queryClient.fetchQuery({
        queryKey: gameReportKeys.detail(reportId),
        queryFn: ({ signal }) => getGameReport(reportId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** The lists and the sidebar counts load again: a status change moves a report in or out of the open ones. */
function reloadLists(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: gameReportKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inboxCountKeys.all }),
  ]);
}

/** Saves a change or a note: the answer becomes the cached report. */
export function useUpdateGameReport(): UseMutationResult<
  AdminGameReport,
  Error,
  { reportId: string; body: UpdateInboxItemBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reportId, body }) => updateGameReport(reportId, body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(gameReportKeys.detail(saved.id), saved);
      await reloadLists(queryClient);
    },
  });
}

/**
 * Hide game's first call: the game's emergency switch. Nothing is reloaded yet, so the drawer keeps its
 * state until the report is updated too (`useReloadGameReports` afterwards).
 */
export function useDisableReportedGame(): UseMutationResult<
  void,
  Error,
  { gameId: string; reason: string }
> {
  return useMutation({ mutationFn: ({ gameId, reason }) => disableGame(gameId, reason) });
}

/** Loads every report and list again: every report of a hidden game shows it disabled. */
export function useReloadGameReports(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: gameReportKeys.details() }),
      reloadLists(queryClient),
    ]);
  }, [queryClient]);
}
