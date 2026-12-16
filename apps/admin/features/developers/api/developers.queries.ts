import type {
  AdminDeveloper,
  AdminDeveloperListItem,
  ListDevelopersQuery,
  UpdateDeveloperBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ListResult } from '@/services/api-client';

import { getDeveloper, listDevelopers, updateDeveloper } from './developers.api';

/** Cache keys of the developers (kyp/adminpanel/conventions.md section 1). */
export const developerKeys = {
  all: ['developers'] as const,
  lists: () => [...developerKeys.all, 'list'] as const,
  list: (params: ListDevelopersQuery) => [...developerKeys.lists(), params] as const,
  detail: (developerId: string) => [...developerKeys.all, 'detail', developerId] as const,
};

/** One page of developers; the previous page stays on screen while the next loads. */
export function useDevelopers(
  params: ListDevelopersQuery,
): UseQueryResult<ListResult<AdminDeveloperListItem>> {
  return useQuery({
    queryKey: developerKeys.list(params),
    queryFn: ({ signal }) => listDevelopers(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One developer. */
export function useDeveloper(developerId: string): UseQueryResult<AdminDeveloper> {
  return useQuery({
    queryKey: developerKeys.detail(developerId),
    queryFn: ({ signal }) => getDeveloper(developerId, signal),
  });
}

/** Reads a developer again past the cache: after a stale save. */
export function useFetchLatestDeveloper(): (developerId: string) => Promise<AdminDeveloper> {
  const queryClient = useQueryClient();
  return useCallback(
    (developerId: string) =>
      queryClient.fetchQuery({
        queryKey: developerKeys.detail(developerId),
        queryFn: ({ signal }) => getDeveloper(developerId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** Saves a change: the answer becomes the cached developer, and the lists load again. */
export function useUpdateDeveloper(): UseMutationResult<
  AdminDeveloper,
  Error,
  { developerId: string; body: UpdateDeveloperBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ developerId, body }) => updateDeveloper(developerId, body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(developerKeys.detail(saved.id), saved);
      await queryClient.invalidateQueries({ queryKey: developerKeys.lists() });
    },
  });
}
