/**
 * Contracts of the player's library `/v1/me/…` (kyp/backend/api-design.md, player-library; decision
 * BE-0021): favorites and recently played. Games are named by their public slug, the only name the website
 * knows; the API stores the game's id, so a later rename keeps the row.
 */
import { z } from 'zod';

import { SlugSchema } from '../common/slug.js';
import { PublicGameSummarySchema } from '../games/public-game.schemas.js';

/** The most favorites one player can keep. */
export const FAVORITES_MAX = 1_000;
/** The most slugs one sync call takes; the website sends a longer browser list in parts. */
export const FAVORITES_SYNC_MAX = 200;
/** Recently played keeps a player's newest plays, at most this many. */
export const RECENTLY_PLAYED_LIMIT = 50;

/** `POST /v1/me/favorites/sync`: the favorites kept in the browser, merged into the account once. */
export const FavoritesSyncBodySchema = z.strictObject({
  slugs: z.array(SlugSchema).max(FAVORITES_SYNC_MAX),
});

/** The answer to a favorites sync: every favorite of the account that players can see, newest first. */
export const FavoriteSlugsSchema = z.object({ slugs: z.array(z.string()) });

/** One game the player played, with the last time they played it. */
export const RecentlyPlayedEntrySchema = z.object({
  game: PublicGameSummarySchema,
  playedAt: z.iso.datetime(),
});

/** `POST /v1/me/recently-played/sync`: plays kept in the browser (or one new play), merged by latest time. */
export const RecentlyPlayedSyncBodySchema = z.strictObject({
  plays: z
    .array(z.strictObject({ slug: SlugSchema, playedAt: z.iso.datetime() }))
    .min(1)
    .max(RECENTLY_PLAYED_LIMIT),
});

export type FavoritesSyncBody = z.infer<typeof FavoritesSyncBodySchema>;
export type FavoriteSlugs = z.infer<typeof FavoriteSlugsSchema>;
export type RecentlyPlayedEntry = z.infer<typeof RecentlyPlayedEntrySchema>;
export type RecentlyPlayedSyncBody = z.infer<typeof RecentlyPlayedSyncBodySchema>;
