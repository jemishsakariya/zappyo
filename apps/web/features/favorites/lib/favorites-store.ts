import {
  addFavorite,
  FAVORITES_STORAGE_KEY,
  parseFavorites,
  readFavoritesText,
  removeFavorite,
  storeFavorites,
} from './favorites-storage';

/*
 * The one source the favorites hook reads (`useSyncExternalStore`): the device list, with a change event so
 * every island on the page (the heart, the header count, the card marks, the favorites page) updates at
 * once, and the `storage` event so other tabs follow too.
 */

/** Fired on `window` when this tab changes the favorites. */
const FAVORITES_CHANGE_EVENT = 'zappyo:favorites-change';

let lastText: string | null | undefined;
let lastSlugs: readonly string[] = [];

/** The current list. The same array while the stored text is the same, as React needs. */
export function favoritesSnapshot(): readonly string[] {
  const text = readFavoritesText(window.localStorage);
  if (text !== lastText) {
    lastText = text;
    lastSlugs = parseFavorites(text);
  }
  return lastSlugs;
}

/** On the server the list is not known: it lives on the device. */
export function favoritesServerSnapshot(): null {
  return null;
}

/** Calls `onChange` when the list changes in this tab or another one. */
export function subscribeToFavorites(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === FAVORITES_STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener(FAVORITES_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(FAVORITES_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

function save(next: readonly string[]): void {
  if (next === favoritesSnapshot()) {
    return;
  }
  // Blocked storage keeps the old list: the heart then shows what is really saved.
  if (storeFavorites(window.localStorage, next)) {
    window.dispatchEvent(new Event(FAVORITES_CHANGE_EVENT));
  }
}

/** Adds a game, first in the list. */
export function saveFavorite(slug: string): void {
  save(addFavorite(favoritesSnapshot(), slug));
}

/** Removes a game. */
export function unsaveFavorite(slug: string): void {
  save(removeFavorite(favoritesSnapshot(), slug));
}
