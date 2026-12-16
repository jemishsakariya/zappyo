import type {
  AdminCategory,
  AdminGameListItem,
  BulkGameResult,
  AdminGame,
  AdminGameAds,
  BulkGamesBody,
  CreateGameBody,
  ListGamesQuery,
  ExternalSource,
  PublishCheck,
  PutExternalSourceBody,
  PutGameMediaBody,
  PutRuntimeConfigBody,
  RuntimeConfig,
  SaveGameAdsBody,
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
  changeGameStatus,
  createGame,
  deleteGameForever,
  duplicateGame,
  getGame,
  getPublishCheck,
  listGameCategories,
  listGames,
  getGameAds,
  getRuntimeConfig,
  moveGameToBin,
  orderGames,
  putExternalSource,
  putGameAds,
  putGameMedia,
  putRuntimeConfig,
  restoreGame,
  runBulkGames,
  scheduleGame,
  setGameDisabled,
  updateGame,
  type GameStatusChange,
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
  runtimeConfig: (gameId: string) => [...gameKeys.detail(gameId), 'runtime-config'] as const,
  ads: (gameId: string) => [...gameKeys.detail(gameId), 'ads'] as const,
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

/**
 * Features or unfeatures a game (P3-AD-06): a `PATCH` of `isFeatured` alone with the `updatedAt` read. A
 * refusal reloads the lists, which may hold an older copy of the game.
 */
export function useSetFeatured(): UseMutationResult<
  AdminGame,
  Error,
  { gameId: string; isFeatured: boolean; updatedAt: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, isFeatured, updatedAt }) =>
      updateGame(gameId, { isFeatured, updatedAt }),
    onSuccess: (saved) => showSavedGame(queryClient, saved),
    onError: () => queryClient.invalidateQueries({ queryKey: gameKeys.lists() }),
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

/** The game's player settings (the defaults while none is saved). */
export function useRuntimeConfig(gameId: string): UseQueryResult<RuntimeConfig> {
  return useQuery({
    queryKey: gameKeys.runtimeConfig(gameId),
    queryFn: ({ signal }) => getRuntimeConfig(gameId, signal),
  });
}

/** Reads the player settings again, whatever the cache holds: to reload the latest after a stale save. */
export function useFetchLatestRuntimeConfig(): (gameId: string) => Promise<RuntimeConfig> {
  const queryClient = useQueryClient();
  return useCallback(
    (gameId: string) =>
      queryClient.fetchQuery({
        queryKey: gameKeys.runtimeConfig(gameId),
        queryFn: ({ signal }) => getRuntimeConfig(gameId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/**
 * Saves the player settings. The first save is what makes the orientation count as set, so the publish
 * checklist loads again.
 */
export function useSaveRuntimeConfig(): UseMutationResult<
  RuntimeConfig,
  Error,
  { gameId: string; body: PutRuntimeConfigBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, body }) => putRuntimeConfig(gameId, body),
    onSuccess: async (saved, { gameId }) => {
      queryClient.setQueryData(gameKeys.runtimeConfig(gameId), saved);
      await queryClient.invalidateQueries({ queryKey: gameKeys.publishCheck(gameId) });
    },
  });
}

/**
 * Checks and saves an external game's address. Whatever the result, the address and its check are saved,
 * so the game (its check and version) and the publish checklist load again.
 */
export function useCheckExternalUrl(): UseMutationResult<
  ExternalSource,
  Error,
  { gameId: string; body: PutExternalSourceBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, body }) => putExternalSource(gameId, body),
    onSuccess: async (_source, { gameId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: gameKeys.detail(gameId) }),
        queryClient.invalidateQueries({ queryKey: gameKeys.lists() }),
      ]);
    },
  });
}

/** One action of the Publication tab, with what it sends. */
export type PublicationRequest =
  | { action: GameStatusChange }
  | { action: 'schedule'; publishAt: string }
  | { action: 'disable' | 'enable'; reason: string };

function runPublication(gameId: string, request: PublicationRequest): Promise<AdminGame> {
  switch (request.action) {
    case 'schedule':
      return scheduleGame(gameId, request.publishAt);
    case 'disable':
    case 'enable':
      return setGameDisabled(gameId, request.action === 'disable', request.reason);
    default:
      return changeGameStatus(gameId, request.action);
  }
}

/**
 * A status change or the disable switch. Each answers the whole game: it replaces the cached one (the
 * header's status follows), and the checklist and the game lists load again.
 */
export function useGamePublication(
  gameId: string,
): UseMutationResult<AdminGame, Error, PublicationRequest> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request) => runPublication(gameId, request),
    onSuccess: (saved) => showSavedGame(queryClient, saved),
  });
}

/** Copies a game as a new draft: the copy is cached for its editor, and the lists load again. */
export function useDuplicateGame(): UseMutationResult<AdminGame, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gameId) => duplicateGame(gameId),
    onSuccess: async (copy) => {
      queryClient.setQueryData(gameKeys.detail(copy.id), copy);
      await queryClient.invalidateQueries({ queryKey: gameKeys.lists() });
    },
  });
}

/** Moves a game to the bin; the game (now read only) and the lists load again. */
export function useMoveGameToBin(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gameId) => moveGameToBin(gameId),
    onSuccess: async (_nothing, gameId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: gameKeys.detail(gameId) }),
        queryClient.invalidateQueries({ queryKey: gameKeys.lists() }),
      ]);
    },
  });
}

/** Brings a game back from the bin: the restored game replaces the cached one, and the lists load again. */
export function useRestoreGame(): UseMutationResult<AdminGame, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gameId) => restoreGame(gameId),
    onSuccess: (restored) => showSavedGame(queryClient, restored),
  });
}

/** Deletes a game in the bin for good: it leaves the cache, and the lists load again. */
export function useDeleteGameForever(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gameId) => deleteGameForever(gameId),
    onSuccess: async (_nothing, gameId) => {
      queryClient.removeQueries({ queryKey: gameKeys.detail(gameId) });
      await queryClient.invalidateQueries({ queryKey: gameKeys.lists() });
    },
  });
}

// ── Advertising tab (P5-AD-07) ────────────────────────────────────────────────────────────────────────

/** The game's ads switch and SDK capabilities (`games.view` or `ads.view` may read them). */
export function useGameAds(gameId: string): UseQueryResult<AdminGameAds> {
  return useQuery({
    queryKey: gameKeys.ads(gameId),
    queryFn: ({ signal }) => getGameAds(gameId, signal),
  });
}

/** Reads the game's ads again, whatever the cache holds: to reload the latest after a stale save. */
export function useFetchLatestGameAds(): (gameId: string) => Promise<AdminGameAds> {
  const queryClient = useQueryClient();
  return useCallback(
    (gameId: string) =>
      queryClient.fetchQuery({
        queryKey: gameKeys.ads(gameId),
        queryFn: ({ signal }) => getGameAds(gameId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** Turns the game's ads on or off. A game edit: the game is read again for its new `updatedAt`. */
export function useSaveGameAds(): UseMutationResult<
  AdminGameAds,
  Error,
  { gameId: string; body: SaveGameAdsBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, body }) => putGameAds(gameId, body),
    onSuccess: async (saved, { gameId }) => {
      queryClient.setQueryData(gameKeys.ads(gameId), saved);
      await queryClient.invalidateQueries({ queryKey: gameKeys.detail(gameId), exact: true });
    },
  });
}
