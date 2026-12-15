// @vitest-environment node
import { FAVORITES_SYNC_MAX, GAMES_LOOKUP_MAX } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  addFavorite,
  deviceCopyOfFavorites,
  FAVORITES_LIMIT,
  FAVORITES_STORAGE_KEY,
  isFavoritesFull,
  parseFavorites,
  readFavoritesText,
  favoriteSyncParts,
  withChangesSince,
  removeFavorite,
  sameFavorites,
  storeFavorites,
} from './favorites-storage';

function slugsUpTo(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `game-${String(index)}`);
}

describe('favorites storage', () => {
  it('uses a versioned key and the limit the lookup endpoint takes in one call', () => {
    expect(FAVORITES_STORAGE_KEY).toBe('zappyo:favorites:v1');
    expect(FAVORITES_LIMIT).toBe(500);
    expect(FAVORITES_LIMIT).toBe(GAMES_LOOKUP_MAX);
  });

  it('adds a game first, and only once', () => {
    const one = addFavorite([], 'block-drop');
    expect(one).toEqual(['block-drop']);
    const two = addFavorite(one, 'car-race');
    expect(two).toEqual(['car-race', 'block-drop']);
    expect(addFavorite(two, 'block-drop')).toBe(two);
  });

  it('refuses a slug that is not a slug', () => {
    const list = ['block-drop'];
    expect(addFavorite(list, 'Not A Slug')).toBe(list);
    expect(addFavorite(list, '../admin')).toBe(list);
  });

  it('removes a game, and leaves the list alone for a game that is not there', () => {
    const list = ['car-race', 'block-drop'];
    expect(removeFavorite(list, 'car-race')).toEqual(['block-drop']);
    expect(removeFavorite(list, 'other')).toBe(list);
  });

  it('adds nothing past the limit, so nothing is dropped unseen', () => {
    const full = slugsUpTo(FAVORITES_LIMIT);
    expect(isFavoritesFull(full)).toBe(true);
    expect(isFavoritesFull(full.slice(1))).toBe(false);
    expect(addFavorite(full, 'one-more')).toBe(full);
    expect(addFavorite(full.slice(1), 'one-more')).toHaveLength(FAVORITES_LIMIT);
  });

  it('ignores corrupted storage: not JSON, not a list, bad entries, duplicates, too many', () => {
    expect(parseFavorites(null)).toEqual([]);
    expect(parseFavorites('{not json')).toEqual([]);
    expect(parseFavorites('{"slugs":["a"]}')).toEqual([]);
    expect(parseFavorites('"block-drop"')).toEqual([]);
    expect(parseFavorites('["block-drop", 7, null, "Bad Slug", "block-drop", "car-race"]')).toEqual(
      ['block-drop', 'car-race'],
    );
    expect(parseFavorites(JSON.stringify(slugsUpTo(FAVORITES_LIMIT + 20)))).toHaveLength(
      FAVORITES_LIMIT,
    );
  });

  it('never throws when storage is blocked', () => {
    const blocked = {
      getItem: (): string | null => {
        throw new Error('SecurityError');
      },
      setItem: (): void => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(readFavoritesText(blocked)).toBeNull();
    expect(storeFavorites(blocked, ['block-drop'])).toBe(false);
  });

  it('stores the list as JSON under its key', () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string): string | null => saved.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        saved.set(key, value);
      },
    };
    expect(storeFavorites(storage, ['car-race', 'block-drop'])).toBe(true);
    expect(parseFavorites(readFavoritesText(storage))).toEqual(['car-race', 'block-drop']);
  });

  it('keeps the account’s order in the device copy, each game once, up to the device limit', () => {
    expect(deviceCopyOfFavorites(['b-game', 'a-game', 'b-game', 'Not A Slug'])).toEqual([
      'b-game',
      'a-game',
    ]);
    expect(deviceCopyOfFavorites(slugsUpTo(FAVORITES_LIMIT + 20))).toEqual(
      slugsUpTo(FAVORITES_LIMIT),
    );
  });

  it('splits the device list into sync parts, the oldest part first', () => {
    expect(favoriteSyncParts([])).toEqual([]);
    const slugs = slugsUpTo(FAVORITES_SYNC_MAX + 50);
    const parts = favoriteSyncParts(slugs);
    expect(parts.map((part) => part.length)).toEqual([FAVORITES_SYNC_MAX, 50]);
    expect(parts[0]).toEqual(slugs.slice(50));
    expect(parts[1]).toEqual(slugs.slice(0, 50));
  });

  it('keeps the changes the device made while the account was being asked', () => {
    // Nothing changed: the account's list.
    expect(withChangesSince(['a-game', 'b-game'], ['c-game'], ['c-game'])).toEqual([
      'a-game',
      'b-game',
    ]);
    // Added while waiting: first, once. Removed while waiting: left out.
    expect(withChangesSince(['a-game', 'b-game', 'n-game'], ['b-game'], ['n-game'])).toEqual([
      'n-game',
      'a-game',
    ]);
  });

  it('compares lists by their slugs and order', () => {
    expect(sameFavorites(['a-game', 'b-game'], ['a-game', 'b-game'])).toBe(true);
    expect(sameFavorites(['a-game', 'b-game'], ['b-game', 'a-game'])).toBe(false);
    expect(sameFavorites(['a-game'], ['a-game', 'b-game'])).toBe(false);
  });
});
