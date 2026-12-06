import { dataOf, PublicGameSchema, SLUG_PATTERN, type PublicGame } from '@zappyo/validation';

import { cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiNotFoundError } from './api-errors';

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
