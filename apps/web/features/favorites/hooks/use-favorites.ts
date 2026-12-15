'use client';

import { useSyncExternalStore } from 'react';

import {
  favoritesServerSnapshot,
  favoritesSnapshot,
  saveFavorite,
  subscribeToFavorites,
  unsaveFavorite,
} from '../lib/favorites-store';
import { isFavoritesFull } from '../lib/favorites-storage';

export type Favorites = {
  /** The saved slugs, newest first; `null` until the page has read the device (server HTML, hydration). */
  slugs: readonly string[] | null;
  isFavorite: (slug: string) => boolean;
  /** True when no more games can be added. */
  isFull: boolean;
  add: (slug: string) => void;
  remove: (slug: string) => void;
  toggle: (slug: string) => void;
};

/** The visitor's favorites. Every component uses this hook, so none knows where the list lives (FE-0005). */
export function useFavorites(): Favorites {
  const slugs = useSyncExternalStore(
    subscribeToFavorites,
    favoritesSnapshot,
    favoritesServerSnapshot,
  );
  const isFavorite = (slug: string): boolean => slugs?.includes(slug) ?? false;
  return {
    slugs,
    isFavorite,
    isFull: slugs !== null && isFavoritesFull(slugs),
    add: saveFavorite,
    remove: unsaveFavorite,
    toggle: (slug) => {
      if (isFavorite(slug)) {
        unsaveFavorite(slug);
      } else {
        saveFavorite(slug);
      }
    },
  };
}
