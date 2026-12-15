import {
  addFavorite,
  deviceCopyOfFavorites,
  FAVORITES_STORAGE_KEY,
  parseFavorites,
  readFavoritesText,
  removeFavorite,
  sameFavorites,
  storeFavorites,
} from './favorites-storage';

/*
 * The one source the favorites hook reads (`useSyncExternalStore`): the device list, with a change event so
 * every island on the page (the heart, the header count, the card marks, the favorites page) updates at
 * once, and the `storage` event so other tabs follow too. For a logged-in player with a confirmed email the
 * list is a copy of the account's (FE-0026): each change also goes to the account through the remote the
 * account feature sets, and is undone on the device when the account refuses it.
 */

/** Where a logged-in player's changes go as well as the device. */
export type FavoritesRemote = {
  add: (slug: string) => Promise<void>;
  remove: (slug: string) => Promise<void>;
};

let remote: FavoritesRemote | null = null;

/** Sends later changes to the account too, or (with `null`) keeps them on the device only. */
export function setFavoritesRemote(next: FavoritesRemote | null): void {
  remote = next;
}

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

/**
 * Changes the device list, then the account. When the account refuses (or cannot be reached), the device
 * goes back to the list it had, unless something else changed it meanwhile.
 */
function change(
  next: readonly string[],
  toAccount: (account: FavoritesRemote) => Promise<void>,
): void {
  const before = favoritesSnapshot();
  if (sameFavorites(next, before)) {
    return;
  }
  save(next);
  const account = remote;
  if (account === null) {
    return;
  }
  toAccount(account).catch(() => {
    if (sameFavorites(favoritesSnapshot(), next)) {
      save(before);
    }
  });
}

/** Adds a game, first in the list. */
export function saveFavorite(slug: string): void {
  change(addFavorite(favoritesSnapshot(), slug), (account) => account.add(slug));
}

/** Removes a game. */
export function unsaveFavorite(slug: string): void {
  change(removeFavorite(favoritesSnapshot(), slug), (account) => account.remove(slug));
}

/** Makes the device list a copy of the account's (newest first), without sending anything. */
export function replaceFavorites(accountSlugs: readonly string[]): void {
  const next = deviceCopyOfFavorites(accountSlugs);
  if (!sameFavorites(next, favoritesSnapshot())) {
    save(next);
  }
}

/** Empties the device list (logout, account deleted), without sending anything. */
export function clearFavorites(): void {
  replaceFavorites([]);
}
