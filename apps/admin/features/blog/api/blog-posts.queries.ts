import type {
  AdminBlogPost,
  AdminBlogPostSummary,
  ContentPreviewToken,
  ContentRevision,
  ContentRevisionSummary,
  ListBlogPostsQuery,
  ListContentRevisionsQuery,
  UpdateBlogPostBody,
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

import type { ListResult } from '@/services/api-client';

import {
  createBlogPost,
  createBlogPostPreviewToken,
  deleteBlogPost,
  getBlogPost,
  getBlogPostRevision,
  listBlogPostRevisions,
  listBlogPosts,
  publishBlogPost,
  restoreBlogPost,
  restoreBlogPostRevision,
  scheduleBlogPost,
  unpublishBlogPost,
  updateBlogPost,
  type NewBlogPostBody,
} from './blog-posts.api';

/** Cache keys of the blog posts (kyp/adminpanel/conventions.md section 1). */
export const blogPostKeys = {
  all: ['blog-posts'] as const,
  lists: () => [...blogPostKeys.all, 'list'] as const,
  list: (params: ListBlogPostsQuery) => [...blogPostKeys.lists(), params] as const,
  details: () => [...blogPostKeys.all, 'detail'] as const,
  detail: (postId: string) => [...blogPostKeys.details(), postId] as const,
  revisions: (postId: string) => [...blogPostKeys.all, 'revisions', postId] as const,
  revisionList: (postId: string, params: ListContentRevisionsQuery) =>
    [...blogPostKeys.revisions(postId), 'list', params] as const,
  revision: (postId: string, revisionId: string) =>
    [...blogPostKeys.revisions(postId), 'one', revisionId] as const,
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

/** One post, for its editor. */
export function useBlogPost(postId: string): UseQueryResult<AdminBlogPost> {
  return useQuery({
    queryKey: blogPostKeys.detail(postId),
    queryFn: ({ signal }) => getBlogPost(postId, signal),
  });
}

/** Reads the latest version of a post, past the cache: after a stale update. */
export function useFetchLatestBlogPost(): (postId: string) => Promise<AdminBlogPost> {
  const queryClient = useQueryClient();
  return useCallback(
    (postId: string) =>
      queryClient.fetchQuery({
        queryKey: blogPostKeys.detail(postId),
        queryFn: ({ signal }) => getBlogPost(postId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** After a change: the saved post goes into its cache, and the lists and its history load again. */
async function remember(queryClient: QueryClient, saved: AdminBlogPost): Promise<void> {
  queryClient.setQueryData(blogPostKeys.detail(saved.id), saved);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: blogPostKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: blogPostKeys.revisions(saved.id) }),
  ]);
}

export function useCreateBlogPost(): UseMutationResult<AdminBlogPost, Error, NewBlogPostBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createBlogPost(body),
    onSuccess: (created) => remember(queryClient, created),
  });
}

export type BlogPostUpdate = { postId: string; body: UpdateBlogPostBody };

export function useUpdateBlogPost(): UseMutationResult<AdminBlogPost, Error, BlogPostUpdate> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, body }) => updateBlogPost(postId, body),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** A status change of a post, sent with the `updatedAt` of the version shown. */
export type BlogPostStatusRequest =
  { action: 'publish' } | { action: 'schedule'; publishAt: string } | { action: 'unpublish' };

function runStatusRequest(
  postId: string,
  updatedAt: string,
  request: BlogPostStatusRequest,
): Promise<AdminBlogPost> {
  switch (request.action) {
    case 'publish':
      return publishBlogPost(postId, { updatedAt });
    case 'schedule':
      return scheduleBlogPost(postId, { updatedAt, publishAt: request.publishAt });
    case 'unpublish':
      return unpublishBlogPost(postId, { updatedAt });
  }
}

/** Publish, schedule or unpublish a post. */
export function useBlogPostStatus(): UseMutationResult<
  AdminBlogPost,
  Error,
  { post: Pick<AdminBlogPost, 'id' | 'updatedAt'>; request: BlogPostStatusRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ post, request }) => runStatusRequest(post.id, post.updatedAt, request),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** A token for the website's preview of a post. */
export function useBlogPostPreviewToken(): UseMutationResult<ContentPreviewToken, Error, string> {
  return useMutation({ mutationFn: (postId) => createBlogPostPreviewToken(postId) });
}

/** One page of a post's revision history, newest first. */
export function useBlogPostRevisions(
  postId: string,
  params: ListContentRevisionsQuery,
): UseQueryResult<ListResult<ContentRevisionSummary>> {
  return useQuery({
    queryKey: blogPostKeys.revisionList(postId, params),
    queryFn: ({ signal }) => listBlogPostRevisions(postId, params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One revision with its content, while one is chosen. A revision never changes once saved. */
export function useBlogPostRevision(
  postId: string,
  revisionId: string | null,
): UseQueryResult<ContentRevision> {
  return useQuery({
    queryKey: blogPostKeys.revision(postId, revisionId ?? ''),
    queryFn: ({ signal }) => getBlogPostRevision(postId, revisionId ?? '', signal),
    enabled: revisionId !== null,
    staleTime: Infinity,
  });
}

/** Restores a revision as a new one, against the `updatedAt` of the post shown. */
export function useRestoreBlogPostRevision(): UseMutationResult<
  AdminBlogPost,
  Error,
  { post: Pick<AdminBlogPost, 'id' | 'updatedAt'>; revisionId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ post, revisionId }) =>
      restoreBlogPostRevision(post.id, revisionId, { updatedAt: post.updatedAt }),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** Moves a post to the bin; the lists (the bin too) load again and its cached copy goes. */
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

/** Brings a post back from the bin as a draft: it goes into the cache, and the lists load again. */
export function useRestoreBlogPost(): UseMutationResult<AdminBlogPost, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId) => restoreBlogPost(postId),
    onSuccess: (restored) => remember(queryClient, restored),
  });
}
