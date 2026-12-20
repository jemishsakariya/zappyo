import type {
  AdminPage,
  AdminPageSummary,
  ContentPreviewToken,
  ListPageRevisionsQuery,
  ListPagesQuery,
  PageRevision,
  PageRevisionSummary,
  UpdatePageBody,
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
  createPage,
  createPagePreviewToken,
  deletePage,
  getPage,
  getPageRevision,
  listPageRevisions,
  listPages,
  publishPage,
  restorePage,
  restorePageRevision,
  schedulePage,
  unpublishPage,
  updatePage,
  type NewPageBody,
} from './pages.api';

/** Cache keys of the CMS pages (kyp/adminpanel/conventions.md section 1). */
export const pageKeys = {
  all: ['pages'] as const,
  lists: () => [...pageKeys.all, 'list'] as const,
  list: (params: ListPagesQuery) => [...pageKeys.lists(), params] as const,
  details: () => [...pageKeys.all, 'detail'] as const,
  detail: (pageId: string) => [...pageKeys.details(), pageId] as const,
  revisions: (pageId: string) => [...pageKeys.all, 'revisions', pageId] as const,
  revisionList: (pageId: string, params: ListPageRevisionsQuery) =>
    [...pageKeys.revisions(pageId), 'list', params] as const,
  revision: (pageId: string, revisionId: string) =>
    [...pageKeys.revisions(pageId), 'one', revisionId] as const,
};

/** One page of the pages table; the previous page stays on screen while the next loads. */
export function usePages(params: ListPagesQuery): UseQueryResult<ListResult<AdminPageSummary>> {
  return useQuery({
    queryKey: pageKeys.list(params),
    queryFn: ({ signal }) => listPages(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One page, for its editor. */
export function usePage(pageId: string): UseQueryResult<AdminPage> {
  return useQuery({
    queryKey: pageKeys.detail(pageId),
    queryFn: ({ signal }) => getPage(pageId, signal),
  });
}

/** Reads the latest version of a page, past the cache: after a stale update. */
export function useFetchLatestPage(): (pageId: string) => Promise<AdminPage> {
  const queryClient = useQueryClient();
  return useCallback(
    (pageId: string) =>
      queryClient.fetchQuery({
        queryKey: pageKeys.detail(pageId),
        queryFn: ({ signal }) => getPage(pageId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** After a change: the saved page goes into its cache, and the lists load again. */
async function remember(queryClient: QueryClient, saved: AdminPage): Promise<void> {
  queryClient.setQueryData(pageKeys.detail(saved.id), saved);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: pageKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: pageKeys.revisions(saved.id) }),
  ]);
}

export function useCreatePage(): UseMutationResult<AdminPage, Error, NewPageBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createPage(body),
    onSuccess: (created) => remember(queryClient, created),
  });
}

export type PageUpdate = { pageId: string; body: UpdatePageBody };

export function useUpdatePage(): UseMutationResult<AdminPage, Error, PageUpdate> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pageId, body }) => updatePage(pageId, body),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** A status change of a page, sent with the `updatedAt` of the version shown. */
export type PageStatusRequest =
  | { action: 'publish'; confirmLegalReviewPending: boolean }
  | { action: 'schedule'; publishAt: string; confirmLegalReviewPending: boolean }
  | { action: 'unpublish' };

function runStatusRequest(
  pageId: string,
  updatedAt: string,
  request: PageStatusRequest,
): Promise<AdminPage> {
  switch (request.action) {
    case 'publish':
      return publishPage(pageId, {
        updatedAt,
        confirmLegalReviewPending: request.confirmLegalReviewPending,
      });
    case 'schedule':
      return schedulePage(pageId, {
        updatedAt,
        publishAt: request.publishAt,
        confirmLegalReviewPending: request.confirmLegalReviewPending,
      });
    case 'unpublish':
      return unpublishPage(pageId, { updatedAt });
  }
}

/** Publish, schedule or unpublish a page. */
export function usePageStatus(): UseMutationResult<
  AdminPage,
  Error,
  { page: Pick<AdminPage, 'id' | 'updatedAt'>; request: PageStatusRequest }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ page, request }) => runStatusRequest(page.id, page.updatedAt, request),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** A token for the website's preview of a page. */
export function usePagePreviewToken(): UseMutationResult<ContentPreviewToken, Error, string> {
  return useMutation({ mutationFn: (pageId) => createPagePreviewToken(pageId) });
}

/** One page of a page's revision history, newest first. */
export function usePageRevisions(
  pageId: string,
  params: ListPageRevisionsQuery,
): UseQueryResult<ListResult<PageRevisionSummary>> {
  return useQuery({
    queryKey: pageKeys.revisionList(pageId, params),
    queryFn: ({ signal }) => listPageRevisions(pageId, params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One revision with its content, while one is chosen. A revision never changes once saved. */
export function usePageRevision(
  pageId: string,
  revisionId: string | null,
): UseQueryResult<PageRevision> {
  return useQuery({
    queryKey: pageKeys.revision(pageId, revisionId ?? ''),
    queryFn: ({ signal }) => getPageRevision(pageId, revisionId ?? '', signal),
    enabled: revisionId !== null,
    staleTime: Infinity,
  });
}

/** Restores a revision as a new one, against the `updatedAt` of the page shown. */
export function useRestorePageRevision(): UseMutationResult<
  AdminPage,
  Error,
  { page: Pick<AdminPage, 'id' | 'updatedAt'>; revisionId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ page, revisionId }) =>
      restorePageRevision(page.id, revisionId, { updatedAt: page.updatedAt }),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** Moves a page to the bin; the lists (the bin too) load again and its cached copy goes. */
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

/** Brings a page back from the bin as a draft: it goes into the cache, and the lists load again. */
export function useRestorePage(): UseMutationResult<AdminPage, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pageId) => restorePage(pageId),
    onSuccess: (restored) => remember(queryClient, restored),
  });
}
