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
 * One published game, with how to play it (`GET /v1/games/{slug}`), cached on the server under
 * `game:{slug}` for a day: the API refreshes the tag when the game changes (P3-BE-07, P3-PL-02). `null`
 * for a slug that is not a slug and for any game the public may not see.
 */
export async function getGame(slug: string): Promise<PublicGame | null> {
  if (!SLUG_PATTERN.test(slug)) {
    return null;
  }
  try {
    const response = await apiRequest(`/v1/games/${slug}`, {
      schema: PublicGameResponseSchema,
      // `seo`: an SEO settings save changes the page's final values (P4-BE-02). `settings`: the page's
      // rating depends on the rating minimum (settings group `player`, BE-0022), and a settings save
      // refreshes `settings`, not each game's tag (P4-FE-14).
      cache: {
        tags: [cacheTags.game(slug), cacheTags.seo(), cacheTags.settings()],
        revalidateSeconds: CACHE_LIFETIME_SECONDS.item,
      },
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
