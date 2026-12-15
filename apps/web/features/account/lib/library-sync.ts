import type { Player } from '@zappyo/validation';

import {
  clearFavorites,
  favoriteSyncParts,
  favoritesSnapshot,
  replaceFavorites,
  setFavoritesRemote,
  withChangesSince,
} from '@/features/favorites';
import {
  clearPlays,
  playsFromEntries,
  playsSnapshot,
  replacePlays,
  setPlaysRemote,
} from '@/features/recently-played';
import {
  addAccountFavorite,
  getAccountPlays,
  removeAccountFavorite,
  syncAccountPlays,
  syncFavorites,
} from '@/services/player-library.service';

/*
 * Keeps the device's favorites and recently played in step with the account (FE-0026). The account is the
 * source of truth and the device list is its copy:
 *
 * - At login (and when the email gets confirmed in this tab) the device lists are merged into the account,
 *   then replaced by the account's lists.
 * - On a page load with a session, the device lists are replaced by the account's (recently played keeps
 *   a play the account has not had yet).
 * - While logged in, each change is sent too: favorites only with a confirmed email (the API's rule), plays
 *   always.
 * - At logout and account deletion the device lists are emptied, so the next visitor starts clean.
 *
 * A request that fails leaves the device list as it is: the site keeps working, and the next page load tries
 * again.
 */

/** Grows on every start and stop, so the answers of an earlier sync are not written after it ends. */
let generation = 0;

async function syncPlays(merge: boolean, isCurrent: () => boolean): Promise<void> {
  const devicePlays = playsSnapshot();
  const entries =
    merge && devicePlays.length > 0 ? await syncAccountPlays(devicePlays) : await getAccountPlays();
  if (isCurrent()) {
    replacePlays(playsFromEntries(entries));
  }
}

async function syncFavoriteList(merge: boolean, isCurrent: () => boolean): Promise<void> {
  const before = favoritesSnapshot();
  const parts = merge ? favoriteSyncParts(before) : [];
  let accountSlugs = parts.length === 0 ? await syncFavorites([]) : [];
  for (const part of parts) {
    accountSlugs = await syncFavorites(part);
  }
  if (isCurrent()) {
    // A game saved or removed while waiting was sent on its own; the answer may not show it yet.
    replaceFavorites(withChangesSince(accountSlugs, before, favoritesSnapshot()));
  }
}

/**
 * Starts keeping the device lists in step with this player's account. `merge` sends the device lists to
 * the account first (login); without it the account's lists simply replace them (a page load).
 */
export async function startLibrarySync(
  player: Player,
  { merge }: { merge: boolean },
): Promise<void> {
  generation += 1;
  const started = generation;
  const isCurrent = (): boolean => started === generation;

  setPlaysRemote({
    record: async (play) => playsFromEntries(await syncAccountPlays([play])),
  });
  setFavoritesRemote(
    player.isEmailVerified ? { add: addAccountFavorite, remove: removeAccountFavorite } : null,
  );

  const work = [syncPlays(merge, isCurrent).catch(() => undefined)];
  if (player.isEmailVerified) {
    work.push(syncFavoriteList(merge, isCurrent).catch(() => undefined));
  }
  await Promise.all(work);
}

/** Stops sending changes to the account and empties the device lists (logout, account deleted). */
export function stopLibrarySync(): void {
  generation += 1;
  setPlaysRemote(null);
  setFavoritesRemote(null);
  clearFavorites();
  clearPlays();
}
