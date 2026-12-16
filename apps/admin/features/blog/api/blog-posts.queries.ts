import type { AdminBlogPostSummary, ListBlogPostsQuery } from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { deleteBlogPost, listBlogPosts } from './blog-posts.api';

/** Cache keys of the blog posts (kyp/adminpanel/conventions.md section 1). */
export const blogPostKeys = {
  all: ['blog-posts'] as const,
  lists: () => [...blogPostKeys.all, 'list'] as const,
  list: (params: ListBlogPostsQuery) => [...blogPostKeys.lists(), params] as const,
  details: () => [...blogPostKeys.all, 'detail'] as const,
  detail: (postId: string) => [...blogPostKeys.details(), postId] as const,
};

/** One page of the posts table; the previous page stays on screen while the next loads. */
export function useBlogPosts(
  params: ListBlogPostsQuery,
): UseQueryResult<ListResult<AdminBlogPostSummary>> {
  return useQuery({
    queryKey: blogPostKeys.list(params),
    queryFn: ({ signal }) => listBlogPosts(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** Deletes a post; the lists load again and its cached copy goes. */
export function useDeleteBlogPost(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId) => deleteBlogPost(postId),
    onSettled: async (_nothing, _error, postId) => {
      queryClient.removeQueries({ queryKey: blogPostKeys.detail(postId) });
      await queryClient.invalidateQueries({ queryKey: blogPostKeys.lists() });
    },
  });
}
