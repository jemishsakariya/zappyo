import type { JSX } from 'react';

import type { PublicBlogPost } from '@zappyo/validation';
import { cn } from '@zappyo/ui';

export type TableOfContentsProps = {
  entries: PublicBlogPost['tableOfContents'];
  className?: string;
};

/** Indent of each heading level under the post's `h1` (`h2` is flush). */
const LEVEL_INDENT: Readonly<Record<2 | 3 | 4, string>> = { 2: '', 3: 'pl-3', 4: 'pl-6' };

/**
 * "On this page": a link to each `h2`–`h4` of the post. The API builds the list from the saved text with
 * `headingAnchor`, and `RichText` gives each heading the same id (decision 0025 point 6), so every link
 * lands on its heading. Nothing when the post has fewer than two headings.
 */
export function TableOfContents({ entries, className }: TableOfContentsProps): JSX.Element | null {
  if (entries.length < 2) {
    return null;
  }
  return (
    <nav aria-labelledby="post-toc" className={cn('flex flex-col gap-2', className)}>
      <h2 id="post-toc" className="label-mono text-mute">
        On this page
      </h2>
      <ol className="flex flex-col gap-1.5 border-l border-line pl-3">
        {entries.map((entry) => (
          <li key={entry.anchor} className={LEVEL_INDENT[entry.level]}>
            <a
              href={`#${entry.anchor}`}
              className="text-body-sm text-ink no-underline hover:underline"
            >
              {entry.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
