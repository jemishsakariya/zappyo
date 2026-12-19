/**
 * Whether a game's page must be cross-origin isolated (P8-FE-12, FE-0035), from the public game resource
 * (`GET /v1/games/{slug}`, its `play`), for `proxy.ts` through the cache in `lib/cross-origin-isolation.ts`.
 * The proxy is not a server component, so it passes the API's private address itself and nothing is kept
 * in the Next.js data cache: the proxy's own cache decides how often the API is asked.
 */
import { GamePlaySchema } from '@zappyo/validation';
import { z } from 'zod';

import { needsIsolatedPage } from '@/lib/cross-origin-isolation';

import { apiRequest } from './api-client';
import { ApiNotFoundError } from './api-errors';

/** A page waits at most this long for the answer; without it the last answer read is kept. */
export const GAME_ISOLATION_TIMEOUT_MS = 2_000;

/** Only the part of the game the decision needs; the rest of the resource is not checked here. */
const GamePlayResponseSchema = z.object({ data: z.object({ play: GamePlaySchema }) });

/**
 * Reads the game's switch, never from a cache. `false` for a game the public cannot see (the page answers
 * 404 anyway). Throws the API client's other typed errors.
 */
export async function fetchGameIsolation(apiInternalUrl: string, slug: string): Promise<boolean> {
  try {
    const response = await apiRequest(`/v1/games/${slug}`, {
      schema: GamePlayResponseSchema,
      baseUrl: apiInternalUrl,
      signal: AbortSignal.timeout(GAME_ISOLATION_TIMEOUT_MS),
    });
    return needsIsolatedPage(response.data.play);
  } catch (error) {
    if (error instanceof ApiNotFoundError) {
      return false;
    }
    throw error;
  }
}
