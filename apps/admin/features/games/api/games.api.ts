import {
  AdminCategorySchema,
  AdminGameAdsSchema,
  AdminGameListItemSchema,
  AdminGameSchema,
  BulkGameResultSchema,
  ExternalSourceSchema,
  PublishCheckSchema,
  RuntimeConfigSchema,
  type AdminCategory,
  type AdminGame,
  type AdminGameAds,
  type AdminGameListItem,
  type BulkGameResult,
  type BulkGamesBody,
  type CreateGameBody,
  type ExternalSource,
  type ListGamesQuery,
  type PublishCheck,
  type PutExternalSourceBody,
  type PutGameMediaBody,
  type PutRuntimeConfigBody,
  type RuntimeConfig,
  type SaveGameAdsBody,
  type UpdateGameBody,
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

/** The path of one game, with its id made safe for the path. */
function gamePath(gameId: string): string {
  return `/games/${encodeURIComponent(gameId)}`;
}

/** `GET /games/{id}` (`games.view`): the whole game, also one in the bin. */
export function getGame(gameId: string, signal?: AbortSignal): Promise<AdminGame> {
  return apiClient.get(gamePath(gameId), AdminGameSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PATCH /games/{id}` (`games.edit`): the fields sent change, checked against the `updatedAt` the form
 * loaded (`409 STALE_UPDATE` when someone saved in between). Answers the whole game.
 */
export function updateGame(gameId: string, body: UpdateGameBody): Promise<AdminGame> {
  return apiClient.send('PATCH', gamePath(gameId), AdminGameSchema, { body });
}

/**
 * `PUT /games/{id}/media` (`games.edit`): every media role at once, screenshots in their order, checked
 * against the game's `updatedAt` the form loaded. Answers the whole game.
 */
export function putGameMedia(gameId: string, body: PutGameMediaBody): Promise<AdminGame> {
  return apiClient.send('PUT', `${gamePath(gameId)}/media`, AdminGameSchema, { body });
}

/** `GET /games/{id}/publish-check` (`games.view`): what is still missing before the game can go live. */
export function getPublishCheck(gameId: string, signal?: AbortSignal): Promise<PublishCheck> {
  return apiClient.get(`${gamePath(gameId)}/publish-check`, PublishCheckSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /games/{id}/runtime-config` (`games.view`): the player settings, or the defaults while none is saved. */
export function getRuntimeConfig(gameId: string, signal?: AbortSignal): Promise<RuntimeConfig> {
  return apiClient.get(`${gamePath(gameId)}/runtime-config`, RuntimeConfigSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PUT /games/{id}/runtime-config` (`games.edit`): the whole player configuration, checked against the
 * configuration's own `updatedAt` (`null` while the form showed the defaults).
 */
export function putRuntimeConfig(
  gameId: string,
  body: PutRuntimeConfigBody,
): Promise<RuntimeConfig> {
  return apiClient.send('PUT', `${gamePath(gameId)}/runtime-config`, RuntimeConfigSchema, { body });
}

/**
 * `GET /games/{id}/ads` (`games.view` or `ads.view`, P5-AD-07): whether the game shows ads, with what it
 * asks for through the SDK.
 */
export function getGameAds(gameId: string, signal?: AbortSignal): Promise<AdminGameAds> {
  return apiClient.get(`${gamePath(gameId)}/ads`, AdminGameAdsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PUT /games/{id}/ads` (`games.edit` or `ads.manage`): turns the game's ads on or off. A game edit: it
 * sends the game's `updatedAt`.
 */
export function putGameAds(gameId: string, body: SaveGameAdsBody): Promise<AdminGameAds> {
  return apiClient.send('PUT', `${gamePath(gameId)}/ads`, AdminGameAdsSchema, { body });
}

/**
 * `PUT /games/{id}/external-source` (`games.edit`): checks an external game's address at once and saves it
 * with the result. A game edit: it sends the game's `updatedAt` and answers the new one.
 */
export function putExternalSource(
  gameId: string,
  body: PutExternalSourceBody,
): Promise<ExternalSource> {
  return apiClient.send('PUT', `${gamePath(gameId)}/external-source`, ExternalSourceSchema, {
    body,
  });
}

/** The status changes that take no body (kyp/backend/game-pipeline.md section 11, "Status changes"). */
export type GameStatusChange =
  'submit-for-review' | 'publish' | 'cancel-schedule' | 'unpublish' | 'archive';

/**
 * `POST /games/{id}/{change}`: Send for review (`games.edit`), Publish, Cancel schedule, Hide (`unpublish`)
 * and Archive (`games.publish`). Answers the whole game. A change the status does not allow is
 * `409 INVALID_STATE_TRANSITION`; a publish of a game that misses something is `422 GAME_NOT_READY` with
 * the publish check in `details`.
 */
export function changeGameStatus(gameId: string, change: GameStatusChange): Promise<AdminGame> {
  return apiClient.send('POST', `${gamePath(gameId)}/${change}`, AdminGameSchema, {});
}

/** `POST /games/{id}/schedule` (`games.publish`): publish at a time in the future, or move that time. */
export function scheduleGame(gameId: string, publishAt: string): Promise<AdminGame> {
  return apiClient.send('POST', `${gamePath(gameId)}/schedule`, AdminGameSchema, {
    body: { publishAt },
  });
}

/**
 * `POST /games/{id}/disable` or `…/enable` (`games.publish`): the emergency switch, with the reason for the
 * audit log. Answers the whole game.
 */
export function setGameDisabled(
  gameId: string,
  isDisabled: boolean,
  reason: string,
): Promise<AdminGame> {
  return apiClient.send(
    'POST',
    `${gamePath(gameId)}/${isDisabled ? 'disable' : 'enable'}`,
    AdminGameSchema,
    { body: { reason } },
  );
}

/** `POST /games/{id}/duplicate` (`games.create`): a new draft copy without builds. Answers the copy. */
export function duplicateGame(gameId: string): Promise<AdminGame> {
  return apiClient.send('POST', `${gamePath(gameId)}/duplicate`, AdminGameSchema, {});
}

/** `DELETE /games/{id}` (`games.delete`): moves the game to the bin, where it can be restored. */
export function moveGameToBin(gameId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', gamePath(gameId));
}

/**
 * `POST /games/{id}/restore` (`games.delete`): brings a game back from the bin. Answers the game.
 * `409 SLUG_TAKEN` when another game took its slug meanwhile.
 */
export function restoreGame(gameId: string): Promise<AdminGame> {
  return apiClient.send('POST', `${gamePath(gameId)}/restore`, AdminGameSchema, {});
}

/**
 * `POST /games/{id}/delete-forever` (`games.delete`): deletes a game in the bin with its builds and files.
 * `409` while a build is uploading or being processed; `503` (nothing deleted) when the cleanup cannot be
 * queued.
 */
export function deleteGameForever(gameId: string): Promise<void> {
  return apiClient.sendWithoutData('POST', `${gamePath(gameId)}/delete-forever`, {});
}
