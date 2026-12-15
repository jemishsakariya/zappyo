import type {
  AdminCollection,
  AdminCollectionSummary,
  ListCollectionsQuery,
  ReplaceCollectionGamesBody,
  UpdateCollectionBody,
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

import { pickerKeys } from '@/components/pickers/catalogue.queries';
import type { ListResult } from '@/services/api-client';

import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  replaceCollectionGames,
  updateCollection,
  type NewCollectionBody,
} from './collections.api';

/** Cache keys of the collections (kyp/adminpanel/conventions.md section 1). */
export const collectionKeys = {
  all: ['collections'] as const,
  lists: () => [...collectionKeys.all, 'list'] as const,
  list: (params: ListCollectionsQuery) => [...collectionKeys.lists(), params] as const,
  details: () => [...collectionKeys.all, 'detail'] as const,
  detail: (collectionId: string) => [...collectionKeys.details(), collectionId] as const,
};

/** One page of collections, for the table; the previous page stays on screen while the next loads. */
export function useCollections(
  params: ListCollectionsQuery,
): UseQueryResult<ListResult<AdminCollectionSummary>> {
  return useQuery({
    queryKey: collectionKeys.list(params),
    queryFn: ({ signal }) => listCollections(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One collection, for its form. */
export function useCollection(collectionId: string): UseQueryResult<AdminCollection> {
  return useQuery({
    queryKey: collectionKeys.detail(collectionId),
    queryFn: ({ signal }) => getCollection(collectionId, signal),
  });
}

/** Reads the latest version of a collection, past the cache: after a stale update. */
export function useFetchLatestCollection(): (collectionId: string) => Promise<AdminCollection> {
  const queryClient = useQueryClient();
  return useCallback(
    (collectionId: string) =>
      queryClient.fetchQuery({
        queryKey: collectionKeys.detail(collectionId),
        queryFn: ({ signal }) => getCollection(collectionId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/**
 * After a change: the saved collection goes into its cache, and the lists load again (titles, counts and
 * statuses show there; the homepage editor's collection select lists the published ones).
 */
async function remember(queryClient: QueryClient, saved: AdminCollection): Promise<void> {
  queryClient.setQueryData(collectionKeys.detail(saved.id), saved);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: collectionKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: pickerKeys.publishedCollections() }),
  ]);
}

export function useCreateCollection(): UseMutationResult<
  AdminCollection,
  Error,
  NewCollectionBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createCollection(body),
    onSuccess: (created) => remember(queryClient, created),
  });
}

export type CollectionUpdate = { collectionId: string; body: UpdateCollectionBody };

export function useUpdateCollection(): UseMutationResult<AdminCollection, Error, CollectionUpdate> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, body }) => updateCollection(collectionId, body),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

export type CollectionGamesUpdate = { collectionId: string; body: ReplaceCollectionGamesBody };

export function useReplaceCollectionGames(): UseMutationResult<
  AdminCollection,
  Error,
  CollectionGamesUpdate
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, body }) => replaceCollectionGames(collectionId, body),
    onSuccess: (saved) => remember(queryClient, saved),
  });
}

/** Deletes a collection; the lists load again and its cached copy goes. */
export function useDeleteCollection(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (collectionId) => deleteCollection(collectionId),
    onSettled: async (_nothing, _error, collectionId) => {
      queryClient.removeQueries({ queryKey: collectionKeys.detail(collectionId) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: collectionKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: pickerKeys.publishedCollections() }),
      ]);
    },
  });
}
