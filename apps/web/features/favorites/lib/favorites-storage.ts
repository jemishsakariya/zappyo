import { FAVORITES_SYNC_MAX, GAMES_LOOKUP_MAX, SLUG_PATTERN } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The visitor's favorite games on this device (FE-0005): game slugs, newest first, under one versioned key.
 * Every read is checked and anything broken is dropped; storage errors never break the page. The functions
 * that change the list are pure, so the rules can be tested without a browser.
 */

/** The localStorage key. */
export const FAVORITES_STORAGE_KEY = 'zappyo:favorites:v1';

/** The most games a device keeps; the API turns this many slugs into tiles in one call. */
export const FAVORITES_LIMIT = GAMES_LOOKUP_MAX;

const StoredFavoritesSchema = z.array(z.unknown());

/** Keeps the valid slugs, each once, in order, up to the limit. */
function cleanSlugs(values: readonly unknown[]): readonly string[] {
  const slugs = new Set<string>();
  for (const value of values) {
    if (typeof value === 'string' && SLUG_PATTERN.test(value)) {
      slugs.add(value);
    }
  }
  return [...slugs].slice(0, FAVORITES_LIMIT);
}

/** The list stored as text, read leniently: not JSON or not a list is no favorites. */
export function parseFavorites(text: string | null): readonly string[] {
  if (text === null) {
    return [];
  }
  try {
    const parsed = StoredFavoritesSchema.safeParse(JSON.parse(text));
    return parsed.success ? cleanSlugs(parsed.data) : [];
  } catch {
    return [];
  }
}

/** The saved text, or `null` when there is none or storage is blocked. */
export function readFavoritesText(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    return storage.getItem(FAVORITES_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Saves the list. Returns false when storage is blocked (private mode, full quota). */
export function storeFavorites(
  storage: Pick<Storage, 'setItem'>,
  slugs: readonly string[],
): boolean {
  try {
    storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(slugs));
    return true;
  } catch {
    return false;
  }
}

/** True when the list holds as many games as a device keeps. */
export function isFavoritesFull(slugs: readonly string[]): boolean {
  return slugs.length >= FAVORITES_LIMIT;
}

/**
 * The list with the game added first. Unchanged when the game is already there, when the slug is not a slug,
 * or when the list is full: a visitor removes a game before adding another, so nothing is dropped unseen.
 */
export function addFavorite(slugs: readonly string[], slug: string): readonly string[] {
  if (slugs.includes(slug) || !SLUG_PATTERN.test(slug) || isFavoritesFull(slugs)) {
    return slugs;
  }
  return [slug, ...slugs];
}

/** The list without the game. */
export function removeFavorite(slugs: readonly string[], slug: string): readonly string[] {
  return slugs.includes(slug) ? slugs.filter((saved) => saved !== slug) : slugs;
}

/**
 * The device copy of the account's favorites (FE-0026): its valid slugs, each once, in the account's order
 * (newest first), cut to what a device keeps.
 */
export function deviceCopyOfFavorites(accountSlugs: readonly string[]): readonly string[] {
  return cleanSlugs(accountSlugs);
}

/**
 * The device's favorites in the parts one sync call takes, oldest part first: the API dates each merged
 * favorite when it arrives, so the newest games arrive last and stay first in the account.
 */
export function favoriteSyncParts(slugs: readonly string[]): readonly (readonly string[])[] {
  const parts: string[][] = [];
  for (let end = slugs.length; end > 0; end -= FAVORITES_SYNC_MAX) {
    parts.push(slugs.slice(Math.max(0, end - FAVORITES_SYNC_MAX), end));
  }
  return parts;
}

/** Whether two lists hold the same slugs in the same order. */
export function sameFavorites(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((slug, index) => slug === right[index]);
}

/**
 * The account's list with the changes the device made while the account was being asked (FE-0026): games
 * added since are kept first, games removed since stay out. Those changes were sent to the account on their
 * own, so the answer may not show them yet.
 */
export function withChangesSince(
  accountSlugs: readonly string[],
  before: readonly string[],
  now: readonly string[],
): readonly string[] {
  const added = now.filter((slug) => !before.includes(slug));
  const removed = new Set(before.filter((slug) => !now.includes(slug)));
  return deviceCopyOfFavorites([...added, ...accountSlugs.filter((slug) => !removed.has(slug))]);
}
