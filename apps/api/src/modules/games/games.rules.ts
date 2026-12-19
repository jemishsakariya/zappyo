/** Pure rules of the games module, tested on their own (games.rules.test.ts). */
import { SLUG_MAX_LENGTH } from '@zappyo/utilities';
import type { GameMediaRole, MediaKind } from '@zappyo/validation';

import { randomIndex } from '../../common/crypto/index.js';

const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** `g` and nine random characters: 36⁹ ≈ 10¹⁴ keys, DNS-safe and lowercase (decision 0013). */
const KEY_RANDOM_LENGTH = 9;

/** The first letter of production game keys; staging uses its own (`GAME_KEY_PREFIX`, decision 0039). */
export const DEFAULT_GAME_KEY_PREFIX = 'g';

/**
 * A new permanent game key, for example `g7k2m9xq4`: the environment's letter (`prefix`) and nine random
 * characters. It starts with a letter and has no `-`, so it can never look like a special host such as
 * `preview-…`, `admin` or `staging-…`, and its first letter tells which environment's server it belongs
 * to: game hosts are `{gameKey}.zappyo.games` for production and staging alike (decision 0039).
 */
export function generateGameKey(
  prefix: string = DEFAULT_GAME_KEY_PREFIX,
  nextIndex: (size: number) => number = randomIndex,
): string {
  let key = prefix;
  for (let index = 0; index < KEY_RANDOM_LENGTH; index += 1) {
    key += KEY_ALPHABET.charAt(nextIndex(KEY_ALPHABET.length));
  }
  return key;
}

/** The primary category must be one of the game's categories; none is fine. */
export function isPrimaryCategoryValid(
  primaryCategoryId: string | null,
  categoryIds: readonly string[],
): boolean {
  return primaryCategoryId === null || categoryIds.includes(primaryCategoryId);
}

/**
 * The asset kinds each media role takes. The preview takes a GIF until video uploads exist (P2-BE-07);
 * every other role is a still image.
 */
const KINDS_BY_ROLE: { readonly [Role in GameMediaRole]: readonly MediaKind[] } = {
  ICON: ['IMAGE'],
  THUMBNAIL: ['IMAGE'],
  FEATURED: ['IMAGE'],
  BANNER: ['IMAGE'],
  SCREENSHOT: ['IMAGE'],
  PREVIEW_VIDEO: ['GIF'],
  SOCIAL: ['IMAGE'],
};

export function mediaKindFitsRole(role: GameMediaRole, kind: MediaKind): boolean {
  return KINDS_BY_ROLE[role].includes(kind);
}

/** The title of a copy: `… (copy)`, cut so it stays within the 120-character title limit. */
export function copyTitleOf(title: string): string {
  const suffix = ' (copy)';
  return `${title.slice(0, 120 - suffix.length)}${suffix}`;
}

/** Slugs to try for a copy, in order: `slug-copy`, `slug-copy-2`, … */
/** Slugs for a game made from a submission: the title's own slug, then `-2`, `-3`… within the length limit. */
export function draftSlugCandidates(
  slug: string,
  count: number,
  maxLength = SLUG_MAX_LENGTH,
): string[] {
  return Array.from({ length: count }, (_unused, index) => {
    if (index === 0) {
      return slug.slice(0, maxLength).replace(/-+$/, '');
    }
    const suffix = `-${String(index + 1)}`;
    return `${slug.slice(0, maxLength - suffix.length).replace(/-+$/, '')}${suffix}`;
  });
}

export function copySlugCandidates(
  slug: string,
  count: number,
  maxLength = SLUG_MAX_LENGTH,
): string[] {
  return Array.from({ length: count }, (_unused, index) => {
    const suffix = index === 0 ? '-copy' : `-copy-${index + 1}`;
    return `${slug.slice(0, maxLength - suffix.length).replace(/-+$/, '')}${suffix}`;
  });
}
