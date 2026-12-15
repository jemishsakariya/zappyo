import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearFavorites,
  favoritesSnapshot,
  replaceFavorites,
  saveFavorite,
  setFavoritesRemote,
  unsaveFavorite,
} from './favorites-store';

afterEach(() => {
  setFavoritesRemote(null);
  window.localStorage.clear();
});

describe('favorites store', () => {
  it('keeps a visitor’s changes on the device only', () => {
    saveFavorite('a-game');
    saveFavorite('b-game');
    unsaveFavorite('a-game');
    expect(favoritesSnapshot()).toEqual(['b-game']);
  });

  it('sends a logged-in player’s changes to the account as well', async () => {
    const remote = { add: vi.fn(() => Promise.resolve()), remove: vi.fn(() => Promise.resolve()) };
    setFavoritesRemote(remote);
    saveFavorite('a-game');
    unsaveFavorite('a-game');
    // Nothing changes, nothing is sent.
    unsaveFavorite('a-game');
    await Promise.resolve();
    expect(remote.add.mock.calls).toEqual([['a-game']]);
    expect(remote.remove.mock.calls).toEqual([['a-game']]);
    expect(favoritesSnapshot()).toEqual([]);
  });

  it('puts the device list back when the account refuses a change', async () => {
    replaceFavorites(['a-game']);
    setFavoritesRemote({
      add: () => Promise.reject(new Error('limit')),
      remove: () => Promise.reject(new Error('offline')),
    });
    saveFavorite('b-game');
    expect(favoritesSnapshot()).toEqual(['b-game', 'a-game']);
    await vi.waitFor(() => {
      expect(favoritesSnapshot()).toEqual(['a-game']);
    });
    unsaveFavorite('a-game');
    expect(favoritesSnapshot()).toEqual([]);
    await vi.waitFor(() => {
      expect(favoritesSnapshot()).toEqual(['a-game']);
    });
  });

  it('replaces the device list with the account’s and empties it, without sending anything', () => {
    const remote = { add: vi.fn(() => Promise.resolve()), remove: vi.fn(() => Promise.resolve()) };
    setFavoritesRemote(remote);
    replaceFavorites(['b-game', 'a-game', 'b-game']);
    expect(favoritesSnapshot()).toEqual(['b-game', 'a-game']);
    clearFavorites();
    expect(favoritesSnapshot()).toEqual([]);
    expect(remote.add).not.toHaveBeenCalled();
    expect(remote.remove).not.toHaveBeenCalled();
  });
});
