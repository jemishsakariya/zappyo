import { describe, expect, it } from 'vitest';

import { categoryBreadcrumb, categoryTagline, categoryTitle, hasRichText } from './category-page';

describe('category page helpers', () => {
  it('names the page and its tagline from the category', () => {
    expect(categoryTitle('Racing')).toBe('Racing Games');
    expect(categoryTagline('Racing')).toBe('Play free racing games online in your browser.');
  });

  it('builds the breadcrumb from Home through the parents to the category', () => {
    expect(
      categoryBreadcrumb({
        name: 'Drift',
        ancestors: [
          { slug: 'sports', name: 'Sports' },
          { slug: 'racing', name: 'Racing' },
        ],
      }),
    ).toEqual([
      { label: 'Home', href: '/' },
      { label: 'Sports', href: '/category/sports' },
      { label: 'Racing', href: '/category/racing' },
      { label: 'Drift' },
    ]);
  });

  it('counts only text, not empty tags, as rich text', () => {
    expect(hasRichText('')).toBe(false);
    expect(hasRichText('<p> </p>')).toBe(false);
    expect(hasRichText('<p>Fast cars.</p>')).toBe(true);
  });
});
