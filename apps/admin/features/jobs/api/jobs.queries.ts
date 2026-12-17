import type {
  FailedBuild,
  ListFailedBuildsQuery,
  ListSystemJobsQuery,
  SystemJob,
  SystemQueues,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { buildKeys, retryBuild } from '@/features/game-builds';
import type { ListResult } from '@/services/api-client';

import { getQueues, listFailedBuilds, listJobs } from './jobs.api';

/** Cache keys of the jobs screens (kyp/adminpanel/conventions.md section 1). */
export const jobKeys = {
  all: ['system-jobs'] as const,
  queues: () => [...jobKeys.all, 'queues'] as const,
  list: (params: ListSystemJobsQuery) => [...jobKeys.all, 'list', params] as const,
  failedBuilds: (params: ListFailedBuildsQuery) =>
    [...jobKeys.all, 'failed-builds', params] as const,
};

/** How often the queue counts are read again while the page is open. */
export const QUEUES_POLL_MS = 15_000;

/** The queue counts, read again every few seconds: they move while the workers run. */
export function useQueues(): UseQueryResult<SystemQueues> {
  return useQuery({
    queryKey: jobKeys.queues(),
    queryFn: ({ signal }) => getQueues(signal),
    refetchInterval: QUEUES_POLL_MS,
  });
}

/** One page of jobs; the previous page stays on screen while the next loads. */
export function useJobs(params: ListSystemJobsQuery): UseQueryResult<ListResult<SystemJob>> {
  return useQuery({
    queryKey: jobKeys.list(params),
    queryFn: ({ signal }) => listJobs(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One page of failed and rejected builds. */
export function useFailedBuilds(
  params: ListFailedBuildsQuery,
): UseQueryResult<ListResult<FailedBuild>> {
  return useQuery({
    queryKey: jobKeys.failedBuilds(params),
    queryFn: ({ signal }) => listFailedBuilds(params, signal),
    placeholderData: keepPreviousData,
  });
}

/**
 * Retry a failed build through its own route (`POST …/builds/{buildId}/retry`, `builds.upload`). The
 * build leaves the failed list and its game's build history is read again.
 */
export function useRetryFailedBuild(): UseMutationResult<unknown, Error, FailedBuild> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (build: FailedBuild) => retryBuild(build.game.id, build.id),
    onSuccess: async (_result, build) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: jobKeys.all }),
        client.invalidateQueries({ queryKey: buildKeys.list(build.game.id) }),
        client.invalidateQueries({ queryKey: buildKeys.details(build.game.id) }),
      ]);
    },
  });
}
