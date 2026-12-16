import type { AdminBlogPost, TableOfContentsEntry } from '@zappyo/validation';
import type { JSX } from 'react';

import { FormSection } from '@/components/form';

const INDENT: Record<TableOfContentsEntry['level'], string> = {
  2: '',
  3: 'pl-4',
  4: 'pl-8',
};

/**
 * What the API calculates from the saved text (P4-AD-12): the reading time (200 words a minute) and the
 * table of contents (headings 2 to 4), shown as the website will show them. Read only: they change when
 * the text is saved.
 */
export function PostFactsCard({
  post,
}: {
  post: Pick<AdminBlogPost, 'readingTimeMinutes' | 'tableOfContents'>;
}): JSX.Element {
  const minutes = post.readingTimeMinutes;
  return (
    <FormSection
      title="Calculated from the saved text"
      description="These change when you save the content."
    >
      <dl className="flex flex-col gap-4 text-body-sm">
        <div className="flex flex-col gap-1">
          <dt className="font-semibold text-ink">Reading time</dt>
          <dd>{minutes === 1 ? '1 minute' : `${String(minutes)} minutes`}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="font-semibold text-ink">Table of contents</dt>
          <dd>
            {post.tableOfContents.length === 0 ? (
              <span className="text-mute">
                No headings yet. Headings 2 to 4 in the content make the table of contents.
              </span>
            ) : (
              <ol aria-label="Table of contents" className="flex flex-col gap-1">
                {post.tableOfContents.map((entry) => (
                  <li key={entry.anchor} className={INDENT[entry.level]}>
                    {entry.text}
                  </li>
                ))}
              </ol>
            )}
          </dd>
        </div>
      </dl>
    </FormSection>
  );
}
