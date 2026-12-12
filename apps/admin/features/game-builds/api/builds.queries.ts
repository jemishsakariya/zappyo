import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AdminBuild, AdminBuildSummary } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { BUILD_POLL_MS, isFinalStatus } from '../lib/build-status';

import { cancelBuild, getBuild, listBuilds, retryBuild, updateBuild } from './builds.api';

/** Cache keys of the builds (kyp/adminpanel/conventions.md section 1). */
export const buildKeys = {
  all: ['builds'] as const,
  list: (gameId: string) => [...buildKeys.all, 'list', gameId] as const,
  detail: (gameId: string, buildId: string) =>
    [...buildKeys.all, 'detail', gameId, buildId] as const,
};

export function useBuilds(gameId: string): UseQueryResult<ListResult<AdminBuildSummary>> {
  return useQuery({
    queryKey: buildKeys.list(gameId),
    queryFn: ({ signal }) => listBuilds(gameId, signal),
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
