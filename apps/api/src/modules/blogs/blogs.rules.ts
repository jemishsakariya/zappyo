/**
 * What a post's save calculates from its cleaned content (P4-BE-08): the reading time and the table of
 * contents. The website shows both as the API sends them and never recounts.
 */
import { headingsOf, plainTextOfHtml, type TableOfContentsEntry } from '@zappyo/validation';

/** An adult reads about this many words a minute online. */
export const READING_WORDS_PER_MINUTE = 200;

/** Minutes to read the post, rounded up; never less than one. */
export function readingTimeMinutes(contentHtml: string): number {
  const text = plainTextOfHtml(contentHtml);
  const words = text === '' ? 0 : text.split(' ').length;
  return Math.max(1, Math.ceil(words / READING_WORDS_PER_MINUTE));
}

/** The `h2`–`h4` headings with the anchors the website gives them (`headingsOf`, decision 0025 point 6). */
export function tableOfContents(contentHtml: string): TableOfContentsEntry[] {
  return headingsOf(contentHtml);
}
