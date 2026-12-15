/**
 * Which website cache tags game changes refresh (kyp/backend/caching.md section 6). The before/after rule
 * for one game is `tagsForGameChange` in `common/catalogue/game-cache-tags.ts`, shared with the builds and
 * external-source services; this file decides which kind of change an edit is.
 */
import { cacheTags, type CacheTag, type UpdateGameBody } from '@zappyo/validation';

import type { GameCacheChange } from '../../common/catalogue/game-cache-tags.js';

/** Fields a game card or a game list shows, or that decide which lists hold the game. */
const LISTING_FIELDS = [
  'title',
  'slug',
  'shortDescription',
  'categoryIds',
  'primaryCategoryId',
  'tagIds',
  'isFeatured',
  'supportedDevices',
  'gameType',
  'integrationMethod',
] as const satisfies ReadonlyArray<keyof UpdateGameBody>;

/** An edit of any listing field is a `listing` change; any other edit only changes the game page. */
export function changeKindOf(body: UpdateGameBody): GameCacheChange {
  return LISTING_FIELDS.some((field) => body[field] !== undefined) ? 'listing' : 'page';
}

/** The manual order decides Popular and Trending: every game list and the homepage. */
export function tagsForGameOrderChange(): CacheTag[] {
  return [cacheTags.games(), cacheTags.home()];
}
