import {
  dataOf,
  listOf,
  PublicGameSchema,
  PublicGameSummarySchema,
  SLUG_PATTERN,
  type PublicGame,
  type PublicGameSort,
  type PublicGameSummary,
} from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags, type CacheTag } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiNotFoundError } from './api-errors';
import { cachedRead, readItemBySlug } from './catalog-request';

const PublicGameResponseSchema = dataOf(PublicGameSchema);

/**
 * How long the website keeps a game, in seconds. Nothing refreshes `game:{slug}` until the API sends
 * refreshes (P3-BE-07), so a publish, an unpublish or a new build shows within a minute; then it becomes
 * `CACHE_LIFETIME_SECONDS.item`.
 */
export const GAME_LIFETIME_SECONDS = 60;

/**
 * One published game, with how to play it (`GET /v1/games/{slug}`), cached on the server under
 * `game:{slug}`. `null` for a slug that is not a slug and for any game the public may not see.
 */
export async function getGame(slug: string): Promise<PublicGame | null> {
  if (!SLUG_PATTERN.test(slug)) {
    return null;
  }
  try {
    const response = await apiRequest(`/v1/games/${slug}`, {
      schema: PublicGameResponseSchema,
      cache: { tags: [cacheTags.game(slug)], revalidateSeconds: GAME_LIFETIME_SECONDS },
    });
    return response.data;
  } catch (error) {
    if (error instanceof ApiNotFoundError) {
      return null;
    }
    throw error;
  }
}

const GameListSchema = listOf(PublicGameSummarySchema);

/** A page of game tiles and where it is in the whole list. */
export type GamePage = z.infer<typeof GameListSchema>;

export type GameListFilter = {
  page?: number;
  pageSize?: number;
  sort?: PublicGameSort;
  /** Only games in this category. */
  category?: string;
  /** Only games with this tag. */
  tag?: string;
};

/** A page of public games (`GET /v1/games`), every list page's data. */
export function listGames(filter: GameListFilter = {}): Promise<GamePage> {
  const tags: CacheTag[] = [cacheTags.games()];
  if (filter.category !== undefined) {
    tags.push(cacheTags.category(filter.category));
  }
  if (filter.tag !== undefined) {
    tags.push(cacheTags.tag(filter.tag));
  }
  return cachedRead('/v1/games', GameListSchema, tags, CACHE_LIFETIME_SECONDS.list, {
    page: filter.page,
    pageSize: filter.pageSize,
    sort: filter.sort,
    category: filter.category,
    tag: filter.tag,
  });
}

/** "More like this" for a game (`GET /v1/games/{slug}/related`); empty for a game that is not public. */
export async function listRelatedGames(slug: string, limit?: number): Promise<PublicGameSummary[]> {
  const related = await readItemBySlug(slug, (checked) =>
    cachedRead(
      `/v1/games/${checked}/related`,
      dataOf(z.array(PublicGameSummarySchema)),
      [cacheTags.game(checked), cacheTags.games()],
      CACHE_LIFETIME_SECONDS.list,
      { limit },
    ),
  );
  return related?.data ?? [];
}
