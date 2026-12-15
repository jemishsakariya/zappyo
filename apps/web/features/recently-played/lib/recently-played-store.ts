import {
  addPlay,
  parsePlays,
  readPlaysText,
  RECENTLY_PLAYED_STORAGE_KEY,
  storePlays,
  type Play,
} from './recently-played-storage';

/*
 * The one source the recently played hook reads (`useSyncExternalStore`): the device list, with a change
 * event so the home strip and the page update at once, and the `storage` event so other tabs follow too.
 */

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

/** Records that the game was played now: it becomes the first game of the list. */
export function recordPlay(slug: string, now: Date = new Date()): void {
  const current = playsSnapshot();
  const next = addPlay(current, slug, now);
  // Blocked storage keeps the old list; playing still works.
  if (next !== current && storePlays(window.localStorage, next)) {
    window.dispatchEvent(new Event(RECENTLY_PLAYED_CHANGE_EVENT));
  }
}
