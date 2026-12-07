import {
  RICH_TEXT_ALLOWED_ATTRIBUTES,
  RICH_TEXT_ALLOWED_TAGS,
  RICH_TEXT_REMOVED_WITH_CONTENT,
  isRichTextImageSource,
  isRichTextNumber,
  parseRichTextLink,
} from '@zappyo/validation';
import DOMPurify, { type DOMPurify as Purifier } from 'dompurify';

/*
 * The viewer's second cleaning (kyp/adminpanel/security.md section 7, AD-0010). The API already cleaned the
 * HTML with sanitize-html when it was saved; this runs the same rules again in the browser with DOMPurify,
 * so a bad row or a bug on the server still cannot run code in the panel. The rules come from
 * `@zappyo/validation` (rich-text-rules.ts), the same list the server uses.
 */

const EVERY_ALLOWED_ATTRIBUTE = [...new Set(Object.values(RICH_TEXT_ALLOWED_ATTRIBUTES).flat())];

/** The attributes this tag may keep; DOMPurify's own list is one for all tags. */
function allowedFor(tag: string): readonly string[] {
  const entry = Object.entries(RICH_TEXT_ALLOWED_ATTRIBUTES).find(([name]) => name === tag);
  return entry?.[1] ?? [];
}

/** Applies the per-tag rules to one element after DOMPurify has cleaned its attributes. */
function applyTagRules(element: Element, mediaBaseUrl: string): void {
  const tag = element.tagName.toLowerCase();
  const allowed = allowedFor(tag);
  for (const name of element.getAttributeNames()) {
    if (!allowed.includes(name)) {
      element.removeAttribute(name);
    }
  }
  if (tag === 'a') {
    const link = parseRichTextLink(element.getAttribute('href') ?? undefined);
    element.removeAttribute('rel');
    if (link === null) {
      element.removeAttribute('href');
    } else {
      element.setAttribute('href', link.href);
      if (link.kind === 'web') {
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }
  }
  if (
    tag === 'img' &&
    !isRichTextImageSource(element.getAttribute('src') ?? undefined, mediaBaseUrl)
  ) {
    // Removed below, once DOMPurify has finished walking the tree.
    element.removeAttribute('src');
  }
  for (const name of ['width', 'height', 'start', 'colspan', 'rowspan']) {
    const value = element.getAttribute(name);
    if (value !== null && !isRichTextNumber(value)) {
      element.removeAttribute(name);
    }
  }
}

const purifiers = new Map<string, Purifier>();

/** One DOMPurify instance per media host, with its hook added once. */
function purifierFor(mediaBaseUrl: string): Purifier {
  let purifier = purifiers.get(mediaBaseUrl);
  if (purifier === undefined) {
    purifier = DOMPurify(window);
    purifier.addHook('afterSanitizeAttributes', (node) => {
      if (node instanceof Element) {
        applyTagRules(node, mediaBaseUrl);
      }
    });
    purifiers.set(mediaBaseUrl, purifier);
  }
  return purifier;
}

/**
 * Cleans rich text for showing in the panel. Runs only in a browser: without a DOM, DOMPurify would hand the
 * HTML back unchanged, so this throws instead.
 */
export function sanitizeRichText(html: string, { mediaBaseUrl }: { mediaBaseUrl: string }): string {
  if (typeof window === 'undefined') {
    throw new Error('sanitizeRichText runs only in the browser.');
  }
  const purifier = purifierFor(mediaBaseUrl);
  if (!purifier.isSupported) {
    throw new Error('This browser cannot clean rich text safely.');
  }
  const fragment = purifier.sanitize(html, {
    ALLOWED_TAGS: [...RICH_TEXT_ALLOWED_TAGS],
    ALLOWED_ATTR: EVERY_ALLOWED_ATTRIBUTE,
    FORBID_CONTENTS: [...RICH_TEXT_REMOVED_WITH_CONTENT],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  if (fragment === null) {
    return '';
  }
  // An image whose address was refused goes whole, as on the server.
  for (const image of fragment.querySelectorAll('img:not([src])')) {
    image.remove();
  }
  const holder = document.createElement('div');
  holder.append(fragment);
  return holder.innerHTML;
}
