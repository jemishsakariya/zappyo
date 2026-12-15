import type { GameStatus } from '@zappyo/validation';

import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

/*
 * Featuring a game (P3-AD-06; decision AD-0012): a game edit (`games.edit`), saved with `PATCH` like the
 * other fields. Only a published game can be featured, as the homepage shows published games only; a
 * featured game can always be unfeatured.
 */

/** Why the game cannot be featured now. */
export const FEATURE_NEEDS_PUBLISHED =
  'Only a published game can be featured: the homepage shows published games only. Publish it first.';

/** Whether the game may be featured now (unfeaturing is always allowed). */
export function mayFeature(game: { status: GameStatus }): boolean {
  return game.status === 'PUBLISHED';
}

/** The toast after a change of the flag. */
export function featuredToast(title: string, isFeatured: boolean): string {
  return `${title} ${isFeatured ? 'is featured' : 'is no longer featured'}. ${WEBSITE_UPDATE_NOTE}`;
}
