import { describe, expect, it } from 'vitest';

import { tagsForMediaAltTextChange } from './media.cache-tags.js';

describe('tagsForMediaAltTextChange', () => {
  it('refreshes the page of each public game that shows the file as a screenshot', () => {
    expect(
      tagsForMediaAltTextChange({ gameSlugs: ['car-race', 'bike-race'], blogPostSlugs: [] }),
    ).toEqual(['game:car-race', 'game:bike-race']);
  });

  it('refreshes the blog cards and the page of each published post that features the file', () => {
    expect(tagsForMediaAltTextChange({ gameSlugs: [], blogPostSlugs: ['news'] })).toEqual([
      'blog',
      'blog-post:news',
    ]);
  });

  it('refreshes nothing for a file no public page shows', () => {
    expect(tagsForMediaAltTextChange({ gameSlugs: [], blogPostSlugs: [] })).toEqual([]);
  });
});
