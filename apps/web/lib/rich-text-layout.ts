import { headingAnchor, plainTextOfHtml } from '@zappyo/validation';

/*
 * What the website adds to rich text after it is cleaned (P4-FE-07, decision 0025 point 6). The input is
 * the output of `sanitizeRichText`: only allowed tags, with attributes the website wrote itself, so these
 * plain text passes over it are safe. Each adds markup the allow-list never lets an admin write.
 */

/** Same pattern as `headingsOf` in `@zappyo/validation`, so the ids match the API's table of contents. */
const HEADING = /<h([234])(\s[^>]*)?>([\s\S]*?)<\/h\1\s*>/gi;

/** The box around a table: it scrolls sideways inside the text column, and the keyboard can reach it. */
export const TABLE_SCROLL_BOX_CLASS = 'my-3 max-w-full overflow-x-auto rounded-lg';

/**
 * Gives each `h2`–`h4` with text an `id` from `headingAnchor`, unique within the text, in order: the
 * anchors a post's table of contents links to. A heading with no text gets none, as in `headingsOf`.
 */
export function addHeadingAnchors(html: string): string {
  const taken = new Set<string>();
  return html.replace(
    HEADING,
    (whole, level: string, attributes: string | undefined, inner: string) => {
      const text = plainTextOfHtml(inner);
      if (text === '') {
        return whole;
      }
      const id = headingAnchor(text, taken);
      return `<h${level} id="${id}"${attributes ?? ''}>${inner}</h${level}>`;
    },
  );
}

/** Puts every table in a box that scrolls sideways, so a wide table never widens the page on a phone. */
export function wrapTables(html: string): string {
  return html
    .replace(/<table(?=[\s>])/gi, `<div class="${TABLE_SCROLL_BOX_CLASS}" tabindex="0"><table`)
    .replace(/<\/table\s*>/gi, '</table></div>');
}

/** Images load when they come near the screen and never hold up the text. */
export function lazyImages(html: string): string {
  return html.replace(/<img(?=[\s/>])/gi, '<img loading="lazy" decoding="async"');
}

/** The three passes, in order, over cleaned rich text. */
export function layOutRichText(cleanHtml: string): string {
  return lazyImages(wrapTables(addHeadingAnchors(cleanHtml)));
}
