// @vitest-environment node
import { GAMES_LOOKUP_MAX } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  addFavorite,
  FAVORITES_LIMIT,
  FAVORITES_STORAGE_KEY,
  isFavoritesFull,
  parseFavorites,
  readFavoritesText,
  removeFavorite,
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
});
