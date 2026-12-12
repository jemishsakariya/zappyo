import {
  AdminCategorySchema,
  AdminGameListItemSchema,
  AdminGameSchema,
  BulkGameResultSchema,
  type AdminCategory,
  type AdminGame,
  type AdminGameListItem,
  type BulkGameResult,
  type BulkGamesBody,
  type CreateGameBody,
  type ListGamesQuery,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the game routes (kyp/backend/api-design.md, games). No React here: the hooks that cache
 * them are in games.queries.ts.
 */

/** `GET /games` (`games.view`): a page of the game table, filtered, searched and sorted. */
export function listGames(
  params: ListGamesQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminGameListItem>> {
  return apiClient.list('/games', AdminGameListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `GET /categories` (`categories.manage` or `games.view`): every category in tree order, for the category
 * filter.
 */
export function listGameCategories(signal?: AbortSignal): Promise<AdminCategory[]> {
  return apiClient.get('/categories', z.array(AdminCategorySchema), {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `POST /games/bulk`: one action on up to 100 games, each checked on its own. The answer has a result per
 * game, in the order sent; a refused game carries the error its one-game route would give.
 */
export function runBulkGames(body: BulkGamesBody): Promise<BulkGameResult[]> {
  return apiClient.send('POST', '/games/bulk', z.array(BulkGameResultSchema), { body });
}

/** `PUT /games/order` (`games.edit`): these games first, in this order, then every other game. */
export function orderGames(orderedGameIds: readonly string[]): Promise<void> {
  return apiClient.sendWithoutData('PUT', '/games/order', {
    body: { orderedGameIds: [...orderedGameIds] },
  });
}

/**
 * `POST /games` (`games.create`): a new draft game. A slug another game uses is `409 SLUG_TAKEN`; without a
 * slug the API makes one from the title.
 */
export function createGame(body: CreateGameBody): Promise<AdminGame> {
  return apiClient.send('POST', '/games', AdminGameSchema, { body });
}

/**
 * The slugs of the games, not in the bin, whose title, slug or game key holds `text`: at most 100, enough to
 * suggest a free slug after a taken one.
 */
export async function findGameSlugs(text: string): Promise<Set<string>> {
  const page = await apiClient.list('/games', AdminGameListItemSchema, {
    query: { q: text, page: 1, pageSize: 100, sort: 'title', deleted: 'exclude' },
  });
  return new Set(page.data.map((game) => game.slug));
}
