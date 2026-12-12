import type {
  AdminCategory,
  AdminGameListItem,
  BulkGameResult,
  AdminGame,
  BulkGamesBody,
  CreateGameBody,
  ListGamesQuery,
  PublishCheck,
  PutGameMediaBody,
  UpdateGameBody,
} from '@zappyo/validation';
import { useCallback } from 'react';
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import {
  createGame,
  getGame,
  getPublishCheck,
  listGameCategories,
  listGames,
  orderGames,
  putGameMedia,
  runBulkGames,
  updateGame,
} from './games.api';

/** Cache keys of the games (kyp/adminpanel/conventions.md section 1). */
export const gameKeys = {
  all: ['games'] as const,
  lists: () => [...gameKeys.all, 'list'] as const,
  list: (params: ListGamesQuery) => [...gameKeys.lists(), params] as const,
  categories: () => [...gameKeys.all, 'categories'] as const,
  /** One game, and what hangs on it (its publish check): invalidating it refreshes both. */
  detail: (gameId: string) => [...gameKeys.all, 'detail', gameId] as const,
  publishCheck: (gameId: string) => [...gameKeys.detail(gameId), 'publish-check'] as const,
};

/** One page of the game table; the previous page stays on screen while the next loads. */
export function useGames(params: ListGamesQuery): UseQueryResult<ListResult<AdminGameListItem>> {
  return useQuery({
    queryKey: gameKeys.list(params),
    queryFn: ({ signal }) => listGames(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** The categories, for the category filter. */
export function useGameCategories(): UseQueryResult<AdminCategory[]> {
  return useQuery({
    queryKey: gameKeys.categories(),
    queryFn: ({ signal }) => listGameCategories(signal),
  });
}

/** Runs a bulk action; the lists load again afterwards, whatever each game's result. */
export function useBulkGames(): UseMutationResult<BulkGameResult[], Error, BulkGamesBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => runBulkGames(body),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: gameKeys.lists() });
    },
  });
}

/** Saves the manual order; the lists load again afterwards. */
export function useOrderGames(): UseMutationResult<void, Error, readonly string[]> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderedGameIds) => orderGames(orderedGameIds),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: gameKeys.lists() });
    },
  });
}

/** Creates a draft game; the lists load again afterwards. */
export function useCreateGame(): UseMutationResult<AdminGame, Error, CreateGameBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createGame(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: gameKeys.lists() });
    },
  });
}

/** One whole game, for the editor. */
export function useGame(gameId: string): UseQueryResult<AdminGame> {
  return useQuery({
    queryKey: gameKeys.detail(gameId),
    queryFn: ({ signal }) => getGame(gameId, signal),
  });
}

/** What the game still misses before it can go live: the editor's warning dots. */
export function usePublishCheck(gameId: string): UseQueryResult<PublishCheck> {
  return useQuery({
    queryKey: gameKeys.publishCheck(gameId),
    queryFn: ({ signal }) => getPublishCheck(gameId, signal),
  });
}

/** Reads the game again, whatever the cache holds: after a stale save, to reload the latest version. */
export function useFetchLatestGame(): (gameId: string) => Promise<AdminGame> {
  const queryClient = useQueryClient();
  return useCallback(
    (gameId: string) =>
      queryClient.fetchQuery({
        queryKey: gameKeys.detail(gameId),
        queryFn: ({ signal }) => getGame(gameId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/**
 * After a save that answers the whole game: the saved game replaces the cached one (the editor's header
 * follows), and the publish checklist and the game lists load again, as both may have changed.
 */
async function showSavedGame(queryClient: QueryClient, saved: AdminGame): Promise<void> {
  queryClient.setQueryData(gameKeys.detail(saved.id), saved);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: gameKeys.publishCheck(saved.id) }),
    queryClient.invalidateQueries({ queryKey: gameKeys.lists() }),
  ]);
}

/** Saves fields of a game (`PATCH`): the Basic tab, and later the Content tab. */
export function useUpdateGame(): UseMutationResult<
  AdminGame,
  Error,
  { gameId: string; body: UpdateGameBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, body }) => updateGame(gameId, body),
    onSuccess: (saved) => showSavedGame(queryClient, saved),
  });
}

/** The Media tab's save (`PUT …/media`). */
export function useSaveGameMedia(): UseMutationResult<
  AdminGame,
  Error,
  { gameId: string; body: PutGameMediaBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, body }) => putGameMedia(gameId, body),
    onSuccess: (saved) => showSavedGame(queryClient, saved),
  });
}
