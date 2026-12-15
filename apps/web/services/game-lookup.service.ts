import { PublicGameSummarySchema, type PublicGameSummary } from '@zappyo/validation';
import { z } from 'zod';

import { apiRequest } from './api-client';

const LookupResponseSchema = z.object({ data: z.array(PublicGameSummarySchema) });

/**
 * The tiles of the games a visitor keeps on their device (favorites, recently played), from the browser:
 * `POST /v1/games/lookup` (P3-BE-15). Only public games come back, in the order given; never cached.
 */
export async function lookupGames(
  slugs: readonly string[],
  signal?: AbortSignal,
): Promise<readonly PublicGameSummary[]> {
  if (slugs.length === 0) {
    return [];
  }
  const response = await apiRequest('/v1/games/lookup', {
    schema: LookupResponseSchema,
    method: 'POST',
    body: { slugs },
    ...(signal === undefined ? {} : { signal }),
  });
  return response.data;
}
