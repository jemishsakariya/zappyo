import { RECENTLY_PLAYED_LIMIT, SLUG_PATTERN } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The games this device played (FE-0005): one entry per game, with the last time it was played, newest
 * first, under one versioned key. Every read is checked and anything broken is dropped; storage errors never
 * break the page. The functions that change the list are pure, so the rules can be tested without a browser.
 */

/** The localStorage key. */
export const RECENTLY_PLAYED_STORAGE_KEY = 'zappyo:recently-played:v1';

/** The most games a device remembers; the account keeps the same number (P3-BE-11). */
export const RECENTLY_PLAYED_MAX = RECENTLY_PLAYED_LIMIT;

/** One game played on this device, with the last time it reached the ready screen. */
export type Play = {
  slug: string;
  /** ISO 8601 time, as the account sync takes it. */
  playedAt: string;
};

const StoredPlaySchema = z.object({
  slug: z.string().regex(SLUG_PATTERN),
  playedAt: z.iso.datetime(),
});
const StoredPlaysSchema = z.array(z.unknown());

/** Keeps the valid plays, each game once (its first, newest entry), up to the limit. */
function cleanPlays(values: readonly unknown[]): readonly Play[] {
  const plays = new Map<string, Play>();
  for (const value of values) {
    const parsed = StoredPlaySchema.safeParse(value);
    if (parsed.success && !plays.has(parsed.data.slug)) {
      plays.set(parsed.data.slug, { slug: parsed.data.slug, playedAt: parsed.data.playedAt });
    }
  }
  return [...plays.values()].slice(0, RECENTLY_PLAYED_MAX);
}

/** The list stored as text, read leniently: not JSON or not a list is no plays. */
export function parsePlays(text: string | null): readonly Play[] {
  if (text === null) {
    return [];
  }
  try {
    const parsed = StoredPlaysSchema.safeParse(JSON.parse(text));
    return parsed.success ? cleanPlays(parsed.data) : [];
  } catch {
    return [];
  }
}

/** The saved text, or `null` when there is none or storage is blocked. */
export function readPlaysText(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    return storage.getItem(RECENTLY_PLAYED_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Saves the list. Returns false when storage is blocked (private mode, full quota). */
export function storePlays(storage: Pick<Storage, 'setItem'>, plays: readonly Play[]): boolean {
  try {
    storage.setItem(RECENTLY_PLAYED_STORAGE_KEY, JSON.stringify(plays));
    return true;
  } catch {
    return false;
  }
}

/**
 * The list with the game first, played at `playedAt`. A game already there moves to the front; the oldest
 * game leaves when the list is full. Unchanged when the slug is not a slug.
 */
export function addPlay(plays: readonly Play[], slug: string, playedAt: Date): readonly Play[] {
  if (!SLUG_PATTERN.test(slug)) {
    return plays;
  }
  const others = plays.filter((play) => play.slug !== slug);
  return [{ slug, playedAt: playedAt.toISOString() }, ...others].slice(0, RECENTLY_PLAYED_MAX);
}

/**
 * Merges two lists of plays (FE-0026): every game once with its latest time, newest first, cut to the
 * limit. Used for the device copy of the account's list, which may hold a play the account has not had yet.
 */
export function mergePlays(left: readonly Play[], right: readonly Play[]): readonly Play[] {
  const latest = new Map<string, Play>();
  for (const play of [...left, ...right]) {
    const known = latest.get(play.slug);
    if (known === undefined || Date.parse(play.playedAt) > Date.parse(known.playedAt)) {
      latest.set(play.slug, play);
    }
  }
  const newestFirst = [...latest.values()].sort(
    (first, second) => Date.parse(second.playedAt) - Date.parse(first.playedAt),
  );
  return cleanPlays(newestFirst);
}

/** The plays of the account's recently played list. */
export function playsFromEntries(
  entries: readonly { game: { slug: string }; playedAt: string }[],
): readonly Play[] {
  return mergePlays(
    entries.map((entry) => ({ slug: entry.game.slug, playedAt: entry.playedAt })),
    [],
  );
}
