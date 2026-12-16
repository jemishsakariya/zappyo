/*
 * Small text rules of the metadata builders (kyp/frontend/seo.md section 2).
 */

/** The longest description search engines show in full; longer ones are cut near it. */
export const DESCRIPTION_MAX_LENGTH = 155;

/** ` — Page {n}` for page 2 and later, so a list's pages are not duplicates of its first page. */
export function pageSuffix(page: number): string {
  return page > 1 ? ` — Page ${String(page)}` : '';
}

/** The text with the page suffix of page 2 and later. */
export function withPageSuffix(text: string, page: number): string {
  return `${text}${pageSuffix(page)}`;
}

/**
 * The text cut cleanly to at most `maxLength` characters: at the last space before the limit, never inside
 * a word, with `…` added. Spaces in a row become one. A text that fits is returned as it is (trimmed).
 */
export function cutDescription(text: string, maxLength = DESCRIPTION_MAX_LENGTH): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  // Leave room for the ellipsis.
  const room = clean.slice(0, maxLength);
  const lastSpace = room.lastIndexOf(' ');
  const cut = lastSpace > 0 ? room.slice(0, lastSpace) : room.slice(0, maxLength - 1);
  return `${cut.replace(/[\s,;:.–—-]+$/u, '')}…`;
}

/** The description of one page: cut near the limit, then the page suffix, all within the limit. */
export function pageDescription(text: string, page: number): string {
  const suffix = pageSuffix(page);
  return `${cutDescription(text, DESCRIPTION_MAX_LENGTH - suffix.length)}${suffix}`;
}
