import type { AdminTag, ListTagsQuery, UpdateTagBody } from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import {
  createTag,
  deleteTag,
  getTag,
  listTags,
  mergeTag,
  updateTag,
  type NewTagBody,
} from './tags.api';

/** Cache keys of the tags (kyp/adminpanel/conventions.md section 1). */
export const tagKeys = {
  all: ['tags'] as const,
  lists: () => [...tagKeys.all, 'list'] as const,
  list: (params: ListTagsQuery) => [...tagKeys.lists(), params] as const,
  detail: (tagId: string) => [...tagKeys.all, 'detail', tagId] as const,
};

/** One page of tags, for the table; the previous page stays on screen while the next loads. */
export function useTags(params: ListTagsQuery): UseQueryResult<ListResult<AdminTag>> {
  return useQuery({
    queryKey: tagKeys.list(params),
    queryFn: ({ signal }) => listTags(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One tag by its id, read only when `tagId` is set: a link that opens its edit dialog. */
export function useTag(tagId: string | null): UseQueryResult<AdminTag> {
  return useQuery({
    queryKey: tagKeys.detail(tagId ?? ''),
    queryFn: ({ signal }) => getTag(tagId ?? '', signal),
    enabled: tagId !== null,
  });
}

/**
 * Every change to a tag can move it between pages (a new name sorts elsewhere) or change its count, so each
 * one loads the lists again, after success and after a refusal alike.
 */
function useTagChange<Result, Variables>(
  change: (variables: Variables) => Promise<Result>,
): UseMutationResult<Result, Error, Variables> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: tagKeys.all });
    },
  });
}

export function useCreateTag(): UseMutationResult<AdminTag, Error, NewTagBody> {
  return useTagChange((body: NewTagBody) => createTag(body));
}

export function useUpdateTag(): UseMutationResult<
  AdminTag,
  Error,
  { tagId: string; body: UpdateTagBody }
> {
  return useTagChange(({ tagId, body }: { tagId: string; body: UpdateTagBody }) =>
    updateTag(tagId, body),
  );
}

export function useMergeTag(): UseMutationResult<
  AdminTag,
  Error,
  { tagId: string; targetTagId: string }
> {
  return useTagChange(({ tagId, targetTagId }: { tagId: string; targetTagId: string }) =>
    mergeTag(tagId, { targetTagId }),
  );
}

export function useDeleteTag(): UseMutationResult<void, Error, string> {
  return useTagChange((tagId: string) => deleteTag(tagId));
}
