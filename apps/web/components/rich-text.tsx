import { cn } from '@zappyo/ui';
import type { JSX } from 'react';

import { getConfig } from '@/lib/config';
import { layOutRichText } from '@/lib/rich-text-layout';
import { sanitizeRichText } from '@/lib/sanitize-rich-text';

export type RichTextProps = {
  /** HTML from the API (already cleaned there); cleaned again here before it is drawn. */
  html: string;
  className?: string;
};

/**
 * The one place the website draws rich text (kyp/frontend/security.md section 4, ui-ux-design-system.md
 * 7.5): it cleans the HTML with the shared rules, gives the headings the anchors a table of contents links to,
 * puts tables in a box that scrolls sideways, then styles headings, paragraphs, links, lists, tables and
 * images from the tokens. A server component, so the text is in the page's HTML. Nothing is drawn for HTML
 * with no text left.
 */
export function RichText({ html, className }: RichTextProps): JSX.Element | null {
  const { webOrigin, mediaOrigin } = getConfig();
  const clean = sanitizeRichText(html, { webOrigin, mediaOrigin });
  if (clean.replace(/<[^>]*>/g, '').trim() === '' && !clean.includes('<img')) {
    return null;
  }
  const laidOut = layOutRichText(clean);
  return (
    <div
      className={cn(
        'max-w-180 text-body-lg text-ink',
        '[&_h2]:mt-6 [&_h2]:text-title-section [&_h3]:mt-5 [&_h3]:text-title-card [&_h4]:mt-4 [&_h4]:text-title-small',
        '[&_p]:mt-3 [&_p:first-child]:mt-0 [&>:first-child]:mt-0 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:pl-6',
        '[&_a]:text-acc [&_a]:underline [&_blockquote]:mt-3 [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-4',
        // An image without its size keeps a 16:9 box, so the text below does not jump when it loads.
        '[&_img]:mt-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg [&_img:not([height])]:aspect-video [&_img:not([height])]:w-full [&_img:not([height])]:object-contain [&_hr]:my-6 [&_hr]:border-line',
        '[&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24 [&_h4]:scroll-mt-24',
        '[&_table]:min-w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_th]:border [&_th]:border-line [&_th]:px-3 [&_th]:py-2',
        '[&_code]:font-mono [&_code]:text-meta',
        className,
      )}
      // Cleaned just above with the shared rich-text rules, then given heading ids, table boxes and lazy
      // images (lib/rich-text-layout.ts), which add no admin-written markup.
      dangerouslySetInnerHTML={{ __html: laidOut }}
    />
  );
}
