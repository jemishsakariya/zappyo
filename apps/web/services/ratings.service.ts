import { GameRatingSchema, type GameRating, type RatingValue } from '@zappyo/validation';
import { z } from 'zod';

import { apiRequest } from './api-client';

/*
 * A game's votes, from the browser (`/v1/games/{slug}/rating`, decision BE-0022). The API knows the voter
 * by the player's session or by its `HttpOnly` voter cookie, so every answer carries this visitor's own
 * vote and the game's summary; nothing is kept on the device. Never cached.
 */

const RatingResponseSchema = z.object({ data: GameRatingSchema });

function ratingPath(slug: string): string {
  return `/v1/games/${encodeURIComponent(slug)}/rating`;
}

/** The visitor's vote and the game's summary. */
export async function getRating(slug: string, signal?: AbortSignal): Promise<GameRating> {
  const response = await apiRequest(ratingPath(slug), {
    schema: RatingResponseSchema,
    ...(signal === undefined ? {} : { signal }),
  });
  return response.data;
}

/** Likes (`1`) or dislikes (`-1`) the game, replacing the visitor's earlier vote. */
export async function vote(slug: string, value: RatingValue): Promise<GameRating> {
  const response = await apiRequest(ratingPath(slug), {
    schema: RatingResponseSchema,
    method: 'PUT',
    body: { value },
  });
  return response.data;
}

/** Takes the visitor's vote back. */
export async function removeVote(slug: string): Promise<GameRating> {
  const response = await apiRequest(ratingPath(slug), {
    schema: RatingResponseSchema,
    method: 'DELETE',
  });
  return response.data;
}
