/**
 * The rich-text rules shared by everyone who handles rich text (kyp/backend/security.md section 1, decision
 * 0015, AD-0010): the API's sanitiser on save, the admin panel's viewer before showing, and the editor's
 * link dialog. One list, so what the editor writes, what the server keeps and what the viewer shows cannot
 * drift apart.
 *
 * Allowed: paragraphs and line breaks, bold, italic, underline, strike, `h2`–`h4` (the page owns `h1`),
 * lists, quotes, code, rules, links, images from our media library, and tables. Everything else is removed.
 */

/** The tags rich text may hold. */
export const RICH_TEXT_ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'hr',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
] as const;

export type RichTextTag = (typeof RICH_TEXT_ALLOWED_TAGS)[number];

/** The attributes each tag may keep; a tag not listed keeps none. */
export const RICH_TEXT_ALLOWED_ATTRIBUTES: Readonly<
  Partial<Record<RichTextTag, readonly string[]>>
> = {
  a: ['href', 'title', 'rel'],
  img: ['src', 'alt', 'width', 'height'],
  ol: ['start'],
  th: ['colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
};

/** Tags removed together with everything inside them (the text of other unknown tags stays). */
export const RICH_TEXT_REMOVED_WITH_CONTENT = [
  'script',
  'style',
  'textarea',
  'option',
  'select',
  'noscript',
  'iframe',
  'object',
  'embed',
  'template',
  'svg',
  'math',
  'title',
] as const;

/*
 * The WHATWG URL parser, a global in browsers and in Node.js. This package is built without the types of
 * either, so the part used here is declared for this file only.
 */
interface ParsedUrl {
  readonly href: string;
  readonly protocol: string;
  readonly origin: string;
  readonly hostname: string;
}
declare const URL: new (input: string) => ParsedUrl;

/** The address schemes a link may use, besides a path on our own site. */
export const RICH_TEXT_LINK_SCHEMES: readonly string[] = ['http:', 'https:', 'mailto:'];

export type RichTextLink =
  /** A path on our own site, such as `/games/space-run`. */
  | { kind: 'path'; href: string }
  /** An `http` or `https` address. */
  | { kind: 'web'; href: string; origin: string; hostname: string }
  | { kind: 'mailto'; href: string };

/**
 * The address a link may keep, normalised, or `null` when it is not allowed: a path on our own site, or an
 * `http`, `https` or `mailto` address. `//host` and `/\host` would leave the site, so they are not paths;
 * `javascript:`, `data:` and every other scheme are refused, however they are spelled.
 */
export function parseRichTextLink(rawHref: string | undefined): RichTextLink | null {
  const href = rawHref?.trim() ?? '';
  if (/^\/(?![/\\])/.test(href)) {
    return { kind: 'path', href };
  }
  let url: ParsedUrl;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!RICH_TEXT_LINK_SCHEMES.includes(url.protocol)) {
    return null;
  }
  return url.protocol === 'mailto:'
    ? { kind: 'mailto', href: url.href }
    : { kind: 'web', href: url.href, origin: url.origin, hostname: url.hostname };
}

/**
 * Whether an image address is a file of our media library: under `/media/` on the assets host
 * (`mediaPublicBaseUrl`, e.g. `https://assets.zappyo.games`), and never climbing out of it with `..`.
 */
export function isRichTextImageSource(
  src: string | undefined,
  mediaPublicBaseUrl: string,
): boolean {
  const address = src?.trim() ?? '';
  const prefix = `${mediaPublicBaseUrl.replace(/\/+$/, '')}/media/`;
  return address.startsWith(prefix) && !address.includes('..');
}

const SMALL_NUMBER = /^\d{1,4}$/;

/** Whether an attribute value is a small whole number (sizes, spans, list starts). */
export function isRichTextNumber(value: string | undefined): boolean {
  return value !== undefined && SMALL_NUMBER.test(value.trim());
}
