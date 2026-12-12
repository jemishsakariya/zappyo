import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  ActivateBuildResult,
  AdminBuild,
  AdminBuildSummary,
  PaginationQuery,
  PreviewToken,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { previewRefreshDelay } from '../lib/build-preview';
import { BUILD_POLL_MS, HISTORY_POLL_MS, isFinalStatus } from '../lib/build-status';

import {
  activateBuild,
  cancelBuild,
  createPreviewToken,
  deleteBuild,
  getBuild,
  listBuilds,
  retryBuild,
  updateBuild,
} from './builds.api';

/** Cache keys of the builds (kyp/adminpanel/conventions.md section 1). */
export const buildKeys = {
  all: ['builds'] as const,
  /** Every page of one game's history; with `params`, one page. */
  list: (gameId: string, params?: PaginationQuery): readonly unknown[] =>
    params === undefined
      ? ([...buildKeys.all, 'list', gameId] as const)
      : ([...buildKeys.all, 'list', gameId, params] as const),
  /** Every build of one game read on its own. */
  details: (gameId: string) => [...buildKeys.all, 'detail', gameId] as const,
  detail: (gameId: string, buildId: string) => [...buildKeys.details(gameId), buildId] as const,
  preview: (gameId: string, buildId: string) =>
    [...buildKeys.all, 'preview', gameId, buildId] as const,
};

/** The newest build, which the status panel follows. */
const NEWEST: PaginationQuery = { page: 1, pageSize: 1 };

export function useNewestBuild(gameId: string): UseQueryResult<AdminBuildSummary | null> {
  return useQuery({
    queryKey: buildKeys.list(gameId, NEWEST),
    queryFn: ({ signal }) => listBuilds(gameId, NEWEST, signal),
    select: (page) => page.data[0] ?? null,
  });
}

/**
 * One page of the version history. While a build on it is still on its way, the page is read again every
 * few seconds, so its status changes without a refresh.
 */
export function useBuildHistory(
  gameId: string,
  params: PaginationQuery,
): UseQueryResult<ListResult<AdminBuildSummary>> {
  return useQuery({
    queryKey: buildKeys.list(gameId, params),
    queryFn: ({ signal }) => listBuilds(gameId, params, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.data.some((build) => !isFinalStatus(build.status)) === true
        ? HISTORY_POLL_MS
        : false,
  });
}

/** One build, read again every two seconds until its status is final. */
export function useBuild(gameId: string, buildId: string): UseQueryResult<AdminBuild> {
  return useQuery({
    queryKey: buildKeys.detail(gameId, buildId),
    queryFn: ({ signal }) => getBuild(gameId, buildId, signal),
    refetchInterval: (query) => {
      const build = query.state.data;
      return build !== undefined && isFinalStatus(build.status) ? false : BUILD_POLL_MS;
    },
  });
}

/**
 * The build's private preview address. A new one is asked for a minute before the current one ends, even
 * while the tab is in the background, so a Restart never meets an ended address. Each preview screen asks
 * for its own (nothing is kept after it closes), and a refused one is not asked again by itself.
 */
export function usePreviewAddress(
  gameId: string,
  buildId: string,
  enabled: boolean,
): UseQueryResult<PreviewToken> {
  return useQuery({
    queryKey: buildKeys.preview(gameId, buildId),
    queryFn: () => createPreviewToken(gameId, buildId),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchIntervalInBackground: true,
    refetchInterval: (query) => {
      const token = query.state.data;
      return token === undefined ? false : previewRefreshDelay(token.expiresAt, Date.now());
    },
  });
}

/** Keeps the answer as the build's cached state and refreshes the history. */
function useShowBuild(gameId: string): (build: AdminBuild) => Promise<void> {
  const queryClient = useQueryClient();
  return async (build) => {
    queryClient.setQueryData(buildKeys.detail(gameId, build.id), build);
    await queryClient.invalidateQueries({ queryKey: buildKeys.list(gameId) });
  };
}

/** Retry: the build goes back to `QUEUED`, and polling starts again. */
export function useRetryBuild(gameId: string): UseMutationResult<AdminBuild, Error, string> {
  const show = useShowBuild(gameId);
  return useMutation({
    mutationFn: (buildId: string) => retryBuild(gameId, buildId),
    onSuccess: show,
  });
}

/**
 * Stop processing: a `QUEUED` build ends `FAILED` / `CANCELLED` at once; a running one is marked
 * `isCancelRequested`, and the worker ends it at its next check (the panel keeps polling).
 */
export function useCancelBuild(gameId: string): UseMutationResult<AdminBuild, Error, string> {
  const show = useShowBuild(gameId);
  return useMutation({
    mutationFn: (buildId: string) => cancelBuild(gameId, buildId),
    onSuccess: show,
  });
}

/** Set entry point, then Retry: the next run starts the game at the chosen file. */
export function useSetEntryPointAndRetry(
  gameId: string,
): UseMutationResult<AdminBuild, Error, { build: AdminBuild; entryPoint: string }> {
  const show = useShowBuild(gameId);
  return useMutation({
    mutationFn: async ({ build, entryPoint }) => {
      await updateBuild(gameId, build.id, { entryPoint, updatedAt: build.updatedAt });
      return retryBuild(gameId, build.id);
    },
    onSuccess: show,
  });
}

/**
 * Make a build live (a newer version or a rollback). The Active tag moves on every cached page of the
 * history at once; the history and the builds read on their own are then read again, without waiting.
 */
export function useActivateBuild(
  gameId: string,
): UseMutationResult<ActivateBuildResult, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (buildId: string) => activateBuild(gameId, buildId),
    onSuccess: (result) => {
      queryClient.setQueriesData<ListResult<AdminBuildSummary>>(
        { queryKey: buildKeys.list(gameId) },
        (page) =>
          page === undefined
            ? page
            : {
                ...page,
                data: page.data.map((build) => ({
                  ...build,
                  isActive: build.id === result.activeBuildId,
                })),
              },
      );
      void queryClient.invalidateQueries({ queryKey: buildKeys.list(gameId) });
      void queryClient.invalidateQueries({ queryKey: buildKeys.details(gameId) });
    },
  });
}

/**
 * Delete a build's files. The history is read again however it ends (without waiting): after a `503`
 * the build is deleted although its files are not queued for removal yet, and its row shows it.
 */
export function useDeleteBuild(gameId: string): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (buildId: string) => deleteBuild(gameId, buildId),
    onSettled: (_result, _error, buildId) => {
      void queryClient.invalidateQueries({ queryKey: buildKeys.list(gameId) });
      void queryClient.invalidateQueries({ queryKey: buildKeys.detail(gameId, buildId) });
    },
  });
}
