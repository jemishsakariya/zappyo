import { Image } from '@tiptap/extension-image';
import { Link } from '@tiptap/extension-link';
import { TableKit } from '@tiptap/extension-table';
import type { Extensions } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { isRichTextImageSource, parseRichTextLink } from '@zappyo/validation';

/*
 * What the editor can make: the shared rich-text allowlist (@zappyo/validation, rich-text-rules.ts). Pasted
 * HTML is read through these nodes and marks only, so anything else (scripts, styles, event attributes,
 * frames) never enters the document. No raw HTML mode exists (kyp/adminpanel/security.md section 9). The
 * server cleans the HTML again before saving it.
 */

export type RichTextExtensionOptions = {
  /** Tables, where the content type allows them (kyp/adminpanel/ui-ux.md section 5). */
  tables: boolean;
  /** The media base address: images must be files of our media library under `{mediaBaseUrl}/media/`. */
  mediaBaseUrl: string;
};

/**
 * Links: a web or email address or a path on our site, cleaned as the server cleans it, and a title. No
 * other attribute is read from pasted HTML (TipTap's link also keeps `target`, `rel` and `class`); the
 * server adds `rel` to links to other sites.
 */
const RichTextLink = Link.extend({
  addAttributes() {
    return {
      href: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          parseRichTextLink(element.getAttribute('href') ?? undefined)?.href ?? null,
      },
      title: { default: null },
    };
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  // Pasted or typed links that break the server's rule stay plain text.
  isAllowedUri: (url) => parseRichTextLink(url) !== null,
  // TipTap's defaults add `target="_blank"` and its own `rel` to every link.
  HTMLAttributes: { target: null, rel: null, class: null },
});

/** Images: only files of our media library (the toolbar's picker); any other pasted image is dropped. */
function richTextImage(mediaBaseUrl: string): Extensions[number] {
  return Image.extend({
    parseHTML() {
      return [
        {
          tag: 'img[src]',
          getAttrs: (element: HTMLElement) =>
            isRichTextImageSource(element.getAttribute('src') ?? undefined, mediaBaseUrl)
              ? null
              : false,
        },
      ];
    },
  }).configure({ inline: false, allowBase64: false });
}

export function richTextExtensions({ tables, mediaBaseUrl }: RichTextExtensionOptions): Extensions {
  return [
    // The page owns `h1`; the link is our own (above).
    StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: false }),
    RichTextLink,
    richTextImage(mediaBaseUrl),
    ...(tables ? [TableKit.configure({ table: { resizable: false } })] : []),
  ];
}
