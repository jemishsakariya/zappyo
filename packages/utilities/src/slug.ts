/** The longest slug we create or accept. Long enough for real titles, short enough for clean URLs. */
export const SLUG_MAX_LENGTH = 80;

/** A valid slug: lowercase letters and digits in words joined by single hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const COMBINING_MARKS = /[̀-ͯ]/g;
const APOSTROPHES = /['’]/g;
const NOT_LETTER_OR_DIGIT = /[^a-z0-9]+/;

/**
 * Turn a title into a URL slug: "Super Mario's Café!" → "super-marios-cafe".
 *
 * Accents are removed. Text with no Latin letters or digits (for example Chinese or Arabic) gives an
 * empty string: there is no safe automatic slug for it, so the caller must ask for one.
 */
export function createSlug(text: string, maxLength: number = SLUG_MAX_LENGTH): string {
  const withoutAccents = text.normalize('NFKD').replace(COMBINING_MARKS, '');
  const words = withoutAccents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(APOSTROPHES, '')
    .split(NOT_LETTER_OR_DIGIT)
    .filter((word) => word.length > 0);

  return joinWordsWithinLength(words, maxLength);
}

/** True when the value already is a valid slug. */
export function isValidSlug(value: string): boolean {
  return value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value);
}

/** Join words with hyphens, stopping before the slug would pass the maximum length. */
function joinWordsWithinLength(words: string[], maxLength: number): string {
  let slug = '';
  for (const word of words) {
    const next = slug === '' ? word : `${slug}-${word}`;
    if (next.length > maxLength) {
      // A single word longer than the limit is cut; otherwise stop at the last whole word.
      return slug === '' ? word.slice(0, maxLength) : slug;
    }
    slug = next;
  }
  return slug;
}
