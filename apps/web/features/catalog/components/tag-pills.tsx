import type { PublicTag } from '@zappyo/validation';
import { TagPill } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

import { routes } from '@/lib/routes';

export type TagPillsProps = {
  tags: readonly Pick<PublicTag, 'slug' | 'name'>[];
  /** What the row is, for screen readers, for example "Tags in Racing Games". */
  label: string;
};

/** A row of "# tag" pills on the page background, each linking to its tag page. Nothing without tags. */
export function TagPills({ tags, label }: TagPillsProps): JSX.Element | null {
  if (tags.length === 0) {
    return null;
  }
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {tags.map((tag) => (
        <li key={tag.slug}>
          <TagPill
            href={routes.tag(tag.slug)}
            label={tag.name}
            surface="page"
            linkComponent={Link}
          />
        </li>
      ))}
    </ul>
  );
}
