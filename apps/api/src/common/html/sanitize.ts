/**
 * The one rich-text sanitiser (kyp/backend/security.md section 1, decision 0015). Every service that writes
 * an HTML column passes the admin's HTML through it first, so what the database holds is already safe.
 *
 * The rules (tags, attributes, link and image addresses) are shared with the admin viewer and the editor
 * through `@zappyo/validation` (rich-text-rules.ts). The allowlist: paragraphs and line breaks, bold, italic, underline, strike, `h2`–`h4` (the page owns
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
import {
  RICH_TEXT_ALLOWED_ATTRIBUTES,
  RICH_TEXT_ALLOWED_TAGS,
  RICH_TEXT_REMOVED_WITH_CONTENT,
  isRichTextImageSource,
  isRichTextNumber,
  parseRichTextLink,
} from '@zappyo/validation';
import sanitizeHtml from 'sanitize-html';

export interface HtmlSanitizerOptions {
  /** The public website, e.g. `https://zappyo.games`: links there are our own. */
  webOrigin: string;
  /** The assets host, e.g. `https://assets.zappyo.games` (`STORAGE_MEDIA_PUBLIC_BASE_URL`). */
  mediaPublicBaseUrl: string;
  /**
   * Hosts whose links do not get `nofollow`: a fixed list, or a reader of the current list (the `seo`
   * settings' `trustedLinkHosts`, read on every call so a settings change applies to the next save).
   */
  trustedLinkHosts?: readonly string[] | (() => readonly string[]);
}

export type SanitizeHtml = (html: string) => string;

/** Keeps the attributes whose value is a small whole number (sizes, spans, list starts). */
function numbersOnly(
  attribs: Readonly<Record<string, string>>,
  names: readonly string[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of names) {
    const value = attribs[name];
    if (value !== undefined && isRichTextNumber(value)) {
      kept[name] = value.trim();
    }
  }
  return kept;
}

/** sanitize-html wants a mutable record of arrays. */
function allowedAttributes(): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(RICH_TEXT_ALLOWED_ATTRIBUTES).map(([tag, names]) => [tag, [...names]]),
  );
}

export function createHtmlSanitizer({
  webOrigin,
  mediaPublicBaseUrl,
  trustedLinkHosts = [],
}: HtmlSanitizerOptions): SanitizeHtml {
  const ownOrigin = new URL(webOrigin).origin;
  const readTrustedHosts =
    typeof trustedLinkHosts === 'function' ? trustedLinkHosts : () => trustedLinkHosts;

  /** `href` (when allowed), `title`, and `rel` for links to other sites, in that order. */
  function linkAttributes(attribs: Readonly<Record<string, string>>): Record<string, string> {
    const link = parseRichTextLink(attribs.href);
    const title = attribs.title;
    const isExternal = link?.kind === 'web' && link.origin !== ownOrigin;
    const isTrusted =
      isExternal &&
      readTrustedHosts().some((host) => host.toLowerCase() === link.hostname.toLowerCase());
    return {
      ...(link === null ? {} : { href: link.href }),
      ...(title === undefined ? {} : { title }),
      ...(isExternal ? { rel: isTrusted ? 'noopener' : 'noopener nofollow' } : {}),
    };
  }

  const options: sanitizeHtml.IOptions = {
    allowedTags: [...RICH_TEXT_ALLOWED_TAGS],
    allowedAttributes: allowedAttributes(),
    // A second guard behind the checks below.
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: [...RICH_TEXT_REMOVED_WITH_CONTENT],
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: linkAttributes(attribs) }),
      img: (tagName, attribs) => {
        const src = attribs.src?.trim() ?? '';
        if (!isRichTextImageSource(src, mediaPublicBaseUrl)) {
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
