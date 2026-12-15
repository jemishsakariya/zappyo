import {
  dataOf,
  FavoriteSlugsSchema,
  RecentlyPlayedEntrySchema,
  SavedProgressSchema,
  type RecentlyPlayedEntry,
  type SavedProgress,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiRequest } from './api-client';

/*
 * The logged-in player's library, from the browser (`/v1/me/…`, decisions BE-0021 and BE-0023): favorites,
 * recently played and saved progress. Favorites and progress need a confirmed email; recently played only a
 * session. The device keeps a copy of the lists (FE-0026). Never cached.
 */

const FavoriteSlugsResponseSchema = dataOf(FavoriteSlugsSchema);
const RecentlyPlayedResponseSchema = dataOf(z.array(RecentlyPlayedEntrySchema));
const SavedProgressResponseSchema = dataOf(SavedProgressSchema);
/** The answer of a route that answers `204 No Content`. */
const NoContentSchema = z.undefined();

function slugPath(prefix: string, slug: string): string {
  return `${prefix}/${encodeURIComponent(slug)}`;
}

/**
 * Merges up to `FAVORITES_SYNC_MAX` slugs into the account and answers every favorite of the account,
 * newest first. With no slugs it only reads them.
 */
export async function syncFavorites(slugs: readonly string[]): Promise<readonly string[]> {
  const response = await apiRequest('/v1/me/favorites/sync', {
    schema: FavoriteSlugsResponseSchema,
    method: 'POST',
    body: { slugs },
  });
  return response.data.slugs;
}

/** Adds a favorite to the account; adding one again changes nothing. */
export async function addAccountFavorite(slug: string): Promise<void> {
  await apiRequest(slugPath('/v1/me/favorites', slug), { schema: NoContentSchema, method: 'PUT' });
}

/** Removes a favorite from the account; removing one that is not there changes nothing. */
export async function removeAccountFavorite(slug: string): Promise<void> {
  await apiRequest(slugPath('/v1/me/favorites', slug), {
    schema: NoContentSchema,
    method: 'DELETE',
  });
}

/** The account's recently played games, newest first. */
export async function getAccountPlays(): Promise<readonly RecentlyPlayedEntry[]> {
  const response = await apiRequest('/v1/me/recently-played', {
    schema: RecentlyPlayedResponseSchema,
  });
  return response.data;
}

/** Merges plays into the account (each game keeps its latest time) and answers the account's list. */
export async function syncAccountPlays(
  plays: readonly { slug: string; playedAt: string }[],
): Promise<readonly RecentlyPlayedEntry[]> {
  const response = await apiRequest('/v1/me/recently-played/sync', {
    schema: RecentlyPlayedResponseSchema,
    method: 'POST',
    body: { plays },
  });
  return response.data;
}

/** The player's save for this game; `data` is `null` when there is none. */
export async function loadProgress(slug: string): Promise<SavedProgress> {
  const response = await apiRequest(slugPath('/v1/me/progress', slug), {
    schema: SavedProgressResponseSchema,
  });
  return response.data;
}

/** Saves the game's value for the player, replacing the last save. */
export async function saveProgress(slug: string, data: unknown): Promise<SavedProgress> {
  const response = await apiRequest(slugPath('/v1/me/progress', slug), {
    schema: SavedProgressResponseSchema,
    method: 'PUT',
    body: { data },
  });
  return response.data;
}
