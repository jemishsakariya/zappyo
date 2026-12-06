/**
 * The one rich-text sanitiser (kyp/backend/security.md section 1, decision 0015). Every service that writes
 * an HTML column passes the admin's HTML through it first, so what the database holds is already safe.
 *
 * The allowlist: paragraphs and line breaks, bold, italic, underline, strike, `h2`–`h4` (the page owns
 * `h1`), lists, quotes, code, rules, links, images from our media library, and tables. Anything else is
 * removed: scripts, styles, iframes, forms, event attributes, `style`, ids and classes. The text inside an
 * unknown tag stays; the content of `script`, `style`, `iframe` and similar tags goes with them.
 *
 * Links: `http`, `https`, `mailto` or a path on our own site (`/games/…`). Every other address, such as
 * `javascript:` or `data:`, loses its `href`. A link to another site gets `rel="noopener nofollow"` (just
 * `noopener` for a host on `trustedLinkHosts`); a link to our own site gets no `rel`. A `rel` or `target`
 * written by the admin is never kept.
 *
 * Images: only files on the assets host under `/media/` (the media library). Any other image is removed.
 */
import sanitizeHtml from 'sanitize-html';

export interface HtmlSanitizerOptions {
  /** The public website, e.g. `https://zappyo.games`: links there are our own. */
  webOrigin: string;
  /** The assets host, e.g. `https://assets.zappyo.games` (`STORAGE_MEDIA_PUBLIC_BASE_URL`). */
  mediaPublicBaseUrl: string;
  /** Hosts whose links do not get `nofollow`. Empty until the SEO settings (Phase 4) offer a list. */
  trustedLinkHosts?: readonly string[];
}

export type SanitizeHtml = (html: string) => string;

const ALLOWED_TAGS = [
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
];

/** Tags removed together with everything inside them. */
const REMOVED_WITH_CONTENT = [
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
];

const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
const SMALL_NUMBER = /^\d{1,4}$/;

/** Keeps the attributes whose value is a small whole number (sizes, spans, list starts). */
function numbersOnly(
  attribs: Readonly<Record<string, string>>,
  names: readonly string[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of names) {
    const value = attribs[name]?.trim();
    if (value !== undefined && SMALL_NUMBER.test(value)) {
      kept[name] = value;
    }
  }
  return kept;
}

export function createHtmlSanitizer({
  webOrigin,
  mediaPublicBaseUrl,
  trustedLinkHosts = [],
}: HtmlSanitizerOptions): SanitizeHtml {
  const ownOrigin = new URL(webOrigin).origin;
  const mediaPrefix = `${mediaPublicBaseUrl.replace(/\/+$/, '')}/media/`;
  const trusted = new Set(trustedLinkHosts.map((host) => host.toLowerCase()));

  /** The address a link may keep, or `null` when it is not allowed. */
  function cleanHref(rawHref: string | undefined): { href: string; isExternal: boolean } | null {
    const href = rawHref?.trim() ?? '';
    // A path on our own site. `//host` and `/\host` would leave the site, so they are not paths.
    if (/^\/(?![/\\])/.test(href)) {
      return { href, isExternal: false };
    }
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      return null;
    }
    if (!LINK_SCHEMES.has(url.protocol)) {
      return null;
    }
    return {
      href: url.href,
      isExternal: url.protocol !== 'mailto:' && url.origin !== ownOrigin,
    };
  }

  /** `href` (when allowed), `title`, and `rel` for links to other sites, in that order. */
  function linkAttributes(attribs: Readonly<Record<string, string>>): Record<string, string> {
    const cleaned = cleanHref(attribs.href);
    const title = attribs.title;
    return {
      ...(cleaned === null ? {} : { href: cleaned.href }),
      ...(title === undefined ? {} : { title }),
      ...(cleaned?.isExternal === true
        ? { rel: trusted.has(new URL(cleaned.href).hostname) ? 'noopener' : 'noopener nofollow' }
        : {}),
    };
  }

  const options: sanitizeHtml.IOptions = {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      ol: ['start'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    // A second guard behind the checks below.
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: REMOVED_WITH_CONTENT,
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: linkAttributes(attribs) }),
      img: (tagName, attribs) => {
        const src = attribs.src?.trim() ?? '';
        if (!src.startsWith(mediaPrefix) || src.includes('..')) {
          return { tagName, attribs: {} };
        }
        return {
          tagName,
          attribs: { src, alt: attribs.alt ?? '', ...numbersOnly(attribs, ['width', 'height']) },
        };
      },
      ol: (tagName, attribs) => ({ tagName, attribs: numbersOnly(attribs, ['start']) }),
      th: (tagName, attribs) => ({
        tagName,
        attribs: numbersOnly(attribs, ['colspan', 'rowspan']),
      }),
      td: (tagName, attribs) => ({
        tagName,
        attribs: numbersOnly(attribs, ['colspan', 'rowspan']),
      }),
    },
    // An image whose address was refused is dropped whole.
    exclusiveFilter: (frame) => frame.tag === 'img' && frame.attribs.src === undefined,
  };

  return (html) => sanitizeHtml(html, options);
}
