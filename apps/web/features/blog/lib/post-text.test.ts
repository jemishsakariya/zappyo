import { describe, expect, it } from 'vitest';

import {
  blogCategoryBreadcrumb,
  postBreadcrumb,
  readingTimeLabel,
  wasUpdatedLater,
} from './post-text';

describe('blog texts', () => {
  it('says the reading time it is given', () => {
    expect(readingTimeLabel(1)).toBe('1 min read');
    expect(readingTimeLabel(12)).toBe('12 min read');
  });

  it('leads from Home through the blog and the category to the post', () => {
    expect(postBreadcrumb({ title: 'Tips', category: { slug: 'guides', name: 'Guides' } })).toEqual(
      [
        { label: 'Home', href: '/' },
        { label: 'Blog', href: '/blog' },
        { label: 'Guides', href: '/blog/category/guides' },
        { label: 'Tips' },
      ],
    );
    expect(postBreadcrumb({ title: 'Tips', category: null })).toEqual([
      { label: 'Home', href: '/' },
      { label: 'Blog', href: '/blog' },
      { label: 'Tips' },
    ]);
    expect(blogCategoryBreadcrumb({ name: 'News' }).at(-1)).toEqual({ label: 'News' });
  });

  it('shows the update date only when the post changed on a later day', () => {
    expect(wasUpdatedLater('2026-12-01T09:00:00.000Z', '2026-12-01T18:00:00.000Z')).toBe(false);
    expect(wasUpdatedLater('2026-12-01T09:00:00.000Z', '2026-12-03T08:00:00.000Z')).toBe(true);
    expect(wasUpdatedLater(null, '2026-12-03T08:00:00.000Z')).toBe(false);
  });
});
