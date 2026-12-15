import {
  addPlay,
  mergePlays,
  parsePlays,
  readPlaysText,
  RECENTLY_PLAYED_STORAGE_KEY,
  storePlays,
  type Play,
} from './recently-played-storage';

/*
 * The one source the recently played hook reads (`useSyncExternalStore`): the device list, with a change
 * event so the home strip and the page update at once, and the `storage` event so other tabs follow too.
 * For a logged-in player the list is a copy of the account's (FE-0026): each new play also goes to the
 * account through the remote the account feature sets, and the account's answer is merged in.
 */

/** Where a logged-in player's new plays go as well as the device: answers the account's list. */
export type PlaysRemote = {
  record: (play: Play) => Promise<readonly Play[]>;
};

let remote: PlaysRemote | null = null;

/** Sends later plays to the account too, or (with `null`) keeps them on the device only. */
export function setPlaysRemote(next: PlaysRemote | null): void {
  remote = next;
}

/** Fired on `window` when this tab records a play. */
const RECENTLY_PLAYED_CHANGE_EVENT = 'zappyo:recently-played-change';

let lastText: string | null | undefined;
let lastPlays: readonly Play[] = [];

/** The current list. The same array while the stored text is the same, as React needs. */
export function playsSnapshot(): readonly Play[] {
  const text = readPlaysText(window.localStorage);
  if (text !== lastText) {
    lastText = text;
    lastPlays = parsePlays(text);
  }
  return lastPlays;
}

/** On the server the list is not known: it lives on the device. */
export function playsServerSnapshot(): null {
  return null;
}

/** Calls `onChange` when the list changes in this tab or another one. */
export function subscribeToPlays(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === RECENTLY_PLAYED_STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener(RECENTLY_PLAYED_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(RECENTLY_PLAYED_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

function save(next: readonly Play[]): void {
  // Blocked storage keeps the old list; playing still works.
  if (storePlays(window.localStorage, next)) {
    window.dispatchEvent(new Event(RECENTLY_PLAYED_CHANGE_EVENT));
  }
}

/** Records that the game was played now: it becomes the first game of the list. */
export function recordPlay(slug: string, now: Date = new Date()): void {
  const current = playsSnapshot();
  const next = addPlay(current, slug, now);
  if (next === current) {
    return;
  }
  save(next);
  const play = next[0];
  if (remote === null || play === undefined) {
    return;
  }
  // The account's answer replaces the copy; a play it did not take stays on the device.
  remote.record(play).then(
    (accountPlays) => {
      replacePlays(accountPlays);
    },
    () => undefined,
  );
}

/** Merges the account's list into the device copy, without sending anything. */
export function replacePlays(accountPlays: readonly Play[]): void {
  const current = playsSnapshot();
  const next = mergePlays(accountPlays, current);
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    save(next);
  }
}

/** Empties the device list (logout, account deleted), without sending anything. */
export function clearPlays(): void {
  if (playsSnapshot().length > 0) {
    save([]);
  }
}
