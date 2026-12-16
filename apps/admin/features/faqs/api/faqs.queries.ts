import type {
  AdminFaqGroup,
  ListFaqGroupsQuery,
  UpdateFaqBody,
  UpdateFaqGroupBody,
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

import type { ListResult } from '@/services/api-client';

import {
  createFaq,
  createFaqGroup,
  deleteFaq,
  deleteFaqGroup,
  listFaqGroups,
  reorderFaqs,
  updateFaq,
  updateFaqGroup,
  type NewFaqBody,
  type NewFaqGroupBody,
} from './faqs.api';

/** Cache keys of the FAQ groups (kyp/adminpanel/conventions.md section 1). */
export const faqKeys = {
  all: ['faq-groups'] as const,
  lists: () => [...faqKeys.all, 'list'] as const,
  list: (params: ListFaqGroupsQuery) => [...faqKeys.lists(), params] as const,
};

/** One page of FAQ groups; the previous page stays on screen while the next loads. */
export function useFaqGroups(
  params: ListFaqGroupsQuery,
): UseQueryResult<ListResult<AdminFaqGroup>> {
  return useQuery({
    queryKey: faqKeys.list(params),
    queryFn: ({ signal }) => listFaqGroups(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** The group as the API answered it goes into every list that holds it; then the lists load again. */
async function remember(queryClient: QueryClient, group: AdminFaqGroup | null): Promise<void> {
  if (group !== null) {
    queryClient.setQueriesData<ListResult<AdminFaqGroup>>({ queryKey: faqKeys.lists() }, (list) =>
      list === undefined
        ? list
        : { ...list, data: list.data.map((item) => (item.id === group.id ? group : item)) },
    );
  }
  await queryClient.invalidateQueries({ queryKey: faqKeys.lists() });
}

export function useCreateFaqGroup(): UseMutationResult<AdminFaqGroup, Error, NewFaqGroupBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createFaqGroup(body),
    onSuccess: () => remember(queryClient, null),
  });
}

export function useUpdateFaqGroup(): UseMutationResult<
  AdminFaqGroup,
  Error,
  { groupId: string; body: UpdateFaqGroupBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, body }) => updateFaqGroup(groupId, body),
    onSuccess: (group) => remember(queryClient, group),
  });
}

export function useDeleteFaqGroup(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId) => deleteFaqGroup(groupId),
    onSettled: () => remember(queryClient, null),
  });
}

export function useCreateFaq(): UseMutationResult<
  AdminFaqGroup,
  Error,
  { groupId: string; body: NewFaqBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, body }) => createFaq(groupId, body),
    onSuccess: (group) => remember(queryClient, group),
  });
}

export function useUpdateFaq(): UseMutationResult<
  AdminFaqGroup,
  Error,
  { faqId: string; body: UpdateFaqBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ faqId, body }) => updateFaq(faqId, body),
    onSuccess: (group) => remember(queryClient, group),
  });
}

/** Saves a new order; a refusal loads the lists again, so the order snaps back. */
export function useReorderFaqs(): UseMutationResult<
  AdminFaqGroup,
  Error,
  { groupId: string; faqIds: string[] }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, faqIds }) => reorderFaqs(groupId, faqIds),
    onSuccess: (group) => remember(queryClient, group),
    onError: () => remember(queryClient, null),
  });
}

export function useDeleteFaq(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (faqId) => deleteFaq(faqId),
    onSettled: () => remember(queryClient, null),
  });
}

/** Loads the groups again, past the cache: after a stale save. */
export function useReloadFaqGroups(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: faqKeys.lists() });
}
