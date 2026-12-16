import type { AdminPageSummary, ListPagesQuery } from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { deletePage, listPages } from './pages.api';

/** Cache keys of the CMS pages (kyp/adminpanel/conventions.md section 1). */
export const pageKeys = {
  all: ['pages'] as const,
  lists: () => [...pageKeys.all, 'list'] as const,
  list: (params: ListPagesQuery) => [...pageKeys.lists(), params] as const,
  details: () => [...pageKeys.all, 'detail'] as const,
  detail: (pageId: string) => [...pageKeys.details(), pageId] as const,
};

/** One page of the pages table; the previous page stays on screen while the next loads. */
export function usePages(params: ListPagesQuery): UseQueryResult<ListResult<AdminPageSummary>> {
  return useQuery({
    queryKey: pageKeys.list(params),
    queryFn: ({ signal }) => listPages(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** Deletes a page; the lists load again and its cached copy goes. */
export function useDeletePage(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pageId) => deletePage(pageId),
    onSettled: async (_nothing, _error, pageId) => {
      queryClient.removeQueries({ queryKey: pageKeys.detail(pageId) });
      await queryClient.invalidateQueries({ queryKey: pageKeys.lists() });
    },
  });
}
