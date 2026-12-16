import type {
  AdminRedirect,
  CreateRedirectBody,
  ListRedirectsQuery,
  UpdateRedirectBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { createRedirect, deleteRedirect, listRedirects, updateRedirect } from './redirects.api';

/** Cache keys of the redirects (kyp/adminpanel/conventions.md section 1). */
export const redirectKeys = {
  all: ['redirects'] as const,
  lists: () => [...redirectKeys.all, 'list'] as const,
  list: (params: ListRedirectsQuery) => [...redirectKeys.lists(), params] as const,
};

/** One page of redirects, for the table; the previous page stays on screen while the next loads. */
export function useRedirects(
  params: ListRedirectsQuery,
): UseQueryResult<ListResult<AdminRedirect>> {
  return useQuery({
    queryKey: redirectKeys.list(params),
    queryFn: ({ signal }) => listRedirects(params, signal),
    placeholderData: keepPreviousData,
  });
}

/**
 * A save can move other redirects (those that pointed at the new source now go to its target), so each
 * change loads the lists again, after success and after a refusal alike.
 */
function useRedirectChange<Result, Variables>(
  change: (variables: Variables) => Promise<Result>,
): UseMutationResult<Result, Error, Variables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: redirectKeys.lists() });
    },
  });
}

export function useCreateRedirect(): UseMutationResult<AdminRedirect, Error, CreateRedirectBody> {
  return useRedirectChange((body: CreateRedirectBody) => createRedirect(body));
}

export function useUpdateRedirect(): UseMutationResult<
  AdminRedirect,
  Error,
  { redirectId: string; body: UpdateRedirectBody }
> {
  return useRedirectChange(
    ({ redirectId, body }: { redirectId: string; body: UpdateRedirectBody }) =>
      updateRedirect(redirectId, body),
  );
}

export function useDeleteRedirect(): UseMutationResult<void, Error, string> {
  return useRedirectChange((redirectId: string) => deleteRedirect(redirectId));
}
