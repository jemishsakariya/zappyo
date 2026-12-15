import 'server-only';

import {
  RICH_TEXT_ALLOWED_ATTRIBUTES,
  RICH_TEXT_ALLOWED_TAGS,
  RICH_TEXT_REMOVED_WITH_CONTENT,
  isRichTextImageSource,
  isRichTextNumber,
  parseRichTextLink,
} from '@zappyo/validation';
import sanitizeHtml from 'sanitize-html';

/*
 * The website's second pass over rich text (kyp/frontend/security.md section 4). The API already cleaned it
 * when it was saved; the website still treats it as untrusted and keeps only what the shared rules of
 * `@zappyo/validation` allow: the same tags and attributes, links that are a path on the site or an http,
 * https or mailto address, and images from our assets host. Links to other sites get
 * `rel="noopener nofollow"`.
 */

export type RichTextOrigins = {
  /** The website's own origin: links there are ours. */
  webOrigin: string;
  /** The assets host: the only place rich-text images may come from. */
  mediaOrigin: string;
};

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

function allowedAttributes(): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(RICH_TEXT_ALLOWED_ATTRIBUTES).map(([tag, names]) => [tag, [...names]]),
  );
}

/** Rich text with everything the shared rules do not allow removed. */
export function sanitizeRichText(
  html: string,
  { webOrigin, mediaOrigin }: RichTextOrigins,
): string {
  const ownOrigin = new URL(webOrigin).origin;
  return sanitizeHtml(html, {
    allowedTags: [...RICH_TEXT_ALLOWED_TAGS],
    allowedAttributes: allowedAttributes(),
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['https', 'http'] },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: [...RICH_TEXT_REMOVED_WITH_CONTENT],
    transformTags: {
      a: (tagName, attribs) => {
        const link = parseRichTextLink(attribs.href);
        const isExternal = link?.kind === 'web' && link.origin !== ownOrigin;
        return {
          tagName,
          attribs: {
            ...(link === null ? {} : { href: link.href }),
            ...(attribs.title === undefined ? {} : { title: attribs.title }),
            ...(isExternal ? { rel: 'noopener nofollow' } : {}),
          },
        };
      },
      img: (tagName, attribs) => {
        const src = attribs.src?.trim() ?? '';
        if (!isRichTextImageSource(src, mediaOrigin)) {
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
    exclusiveFilter: (frame) => frame.tag === 'img' && frame.attribs.src === undefined,
  });
}
