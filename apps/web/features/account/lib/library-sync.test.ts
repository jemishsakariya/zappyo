import { FAVORITES_SYNC_MAX, type RecentlyPlayedEntry } from '@zappyo/validation';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { favoritesSnapshot, saveFavorite } from '@/features/favorites';
import { playsSnapshot, recordPlay } from '@/features/recently-played';
import {
  addAccountFavorite,
  getAccountPlays,
  syncAccountPlays,
  syncFavorites,
} from '@/services/player-library.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { startLibrarySync, stopLibrarySync } from './library-sync';

vi.mock('@/services/player-library.service', () => ({
  addAccountFavorite: vi.fn(() => Promise.resolve()),
  removeAccountFavorite: vi.fn(() => Promise.resolve()),
  getAccountPlays: vi.fn(),
  syncAccountPlays: vi.fn(),
  syncFavorites: vi.fn(),
}));

const PLAYER = {
  id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  email: 'ada@example.test',
  displayName: 'Ada',
  isEmailVerified: true,
  preferences: { theme: 'dark' as const },
};
const MONDAY = '2026-12-14T10:00:00.000Z';
const TUESDAY = '2026-12-15T10:00:00.000Z';

function entry(slug: string, playedAt = MONDAY): RecentlyPlayedEntry {
  return { game: gameSummary({ slug }), playedAt };
}

function storeFavoritesOnDevice(slugs: readonly string[]): void {
  window.localStorage.setItem('zappyo:favorites:v1', JSON.stringify(slugs));
}

afterEach(() => {
  stopLibrarySync();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe('library sync', () => {
  it('at login, merges the device lists into the account and keeps the account’s', async () => {
    storeFavoritesOnDevice(['device-game']);
    recordPlay('played-here', new Date(TUESDAY));
    vi.mocked(syncFavorites).mockResolvedValue(['account-game', 'device-game']);
    vi.mocked(syncAccountPlays).mockResolvedValue([
      entry('played-here', TUESDAY),
      entry('elsewhere'),
    ]);

    await startLibrarySync(PLAYER, { merge: true });

    expect(vi.mocked(syncFavorites).mock.calls).toEqual([[['device-game']]]);
    expect(vi.mocked(syncAccountPlays).mock.calls).toEqual([
      [[{ slug: 'played-here', playedAt: TUESDAY }]],
    ]);
    expect(favoritesSnapshot()).toEqual(['account-game', 'device-game']);
    expect(playsSnapshot().map((play) => play.slug)).toEqual(['played-here', 'elsewhere']);
  });

  it('sends a long favorites list in parts, and keeps the last answer', async () => {
    const slugs = Array.from(
      { length: FAVORITES_SYNC_MAX + 1 },
      (_, index) => `g-${String(index)}`,
    );
    storeFavoritesOnDevice(slugs);
    vi.mocked(syncFavorites).mockResolvedValueOnce(['partial']).mockResolvedValueOnce(slugs);
    vi.mocked(getAccountPlays).mockResolvedValue([]);

    await startLibrarySync(PLAYER, { merge: true });

    expect(vi.mocked(syncFavorites).mock.calls.map(([part]) => part.length)).toEqual([
      FAVORITES_SYNC_MAX,
      1,
    ]);
    expect(favoritesSnapshot()).toEqual(slugs);
  });

  it('on a page load, reads the account’s lists without sending the device’s', async () => {
    storeFavoritesOnDevice(['removed-elsewhere']);
    vi.mocked(syncFavorites).mockResolvedValue(['kept']);
    vi.mocked(getAccountPlays).mockResolvedValue([entry('from-account')]);

    await startLibrarySync(PLAYER, { merge: false });

    expect(vi.mocked(syncFavorites).mock.calls).toEqual([[[]]]);
    expect(syncAccountPlays).not.toHaveBeenCalled();
    expect(favoritesSnapshot()).toEqual(['kept']);
    expect(playsSnapshot().map((play) => play.slug)).toEqual(['from-account']);

    // Later changes go to the account.
    saveFavorite('new-one');
    expect(vi.mocked(addAccountFavorite).mock.calls).toEqual([['new-one']]);
  });

  it('keeps a game saved while the account’s list was on its way', async () => {
    let answer: (slugs: readonly string[]) => void = () => undefined;
    vi.mocked(syncFavorites).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    vi.mocked(getAccountPlays).mockResolvedValue([]);
    const running = startLibrarySync(PLAYER, { merge: false });

    saveFavorite('saved-meanwhile');
    answer(['account-game']);
    await running;

    expect(favoritesSnapshot()).toEqual(['saved-meanwhile', 'account-game']);
    expect(vi.mocked(addAccountFavorite).mock.calls).toEqual([['saved-meanwhile']]);
  });

  it('leaves the favorites on the device until the email is confirmed', async () => {
    storeFavoritesOnDevice(['device-game']);
    vi.mocked(getAccountPlays).mockResolvedValue([]);

    await startLibrarySync({ ...PLAYER, isEmailVerified: false }, { merge: true });

    expect(syncFavorites).not.toHaveBeenCalled();
    expect(favoritesSnapshot()).toEqual(['device-game']);
    saveFavorite('another');
    expect(addAccountFavorite).not.toHaveBeenCalled();
  });

  it('keeps the device lists when the account cannot be reached', async () => {
    storeFavoritesOnDevice(['device-game']);
    vi.mocked(syncFavorites).mockRejectedValue(new Error('offline'));
    vi.mocked(getAccountPlays).mockRejectedValue(new Error('offline'));

    await startLibrarySync(PLAYER, { merge: false });

    expect(favoritesSnapshot()).toEqual(['device-game']);
  });

  it('empties the device lists at logout, and drops the answers of a sync that was running', async () => {
    storeFavoritesOnDevice(['device-game']);
    let answer: (slugs: readonly string[]) => void = () => undefined;
    vi.mocked(syncFavorites).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    vi.mocked(getAccountPlays).mockResolvedValue([]);
    const running = startLibrarySync(PLAYER, { merge: false });

    stopLibrarySync();
    answer(['account-game']);
    await running;

    expect(favoritesSnapshot()).toEqual([]);
    expect(playsSnapshot()).toEqual([]);
    saveFavorite('after-logout');
    expect(addAccountFavorite).not.toHaveBeenCalled();
  });
});
