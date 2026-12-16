import { describe, expect, it } from 'vitest';

import { cacheTags, isKnownCacheTag } from './cache-tags.js';

describe('cacheTags', () => {
  it.each([
    [cacheTags.settings(), 'settings'],
    [cacheTags.navigation(), 'navigation'],
    [cacheTags.home(), 'home'],
    [cacheTags.games(), 'games'],
    [cacheTags.game('car-racing'), 'game:car-racing'],
    [cacheTags.categories(), 'categories'],
    [cacheTags.category('puzzle'), 'category:puzzle'],
    [cacheTags.tags(), 'tags'],
    [cacheTags.tag('retro'), 'tag:retro'],
    [cacheTags.collections(), 'collections'],
    [cacheTags.collection('best-of-2026'), 'collection:best-of-2026'],
    [cacheTags.pages(), 'pages'],
    [cacheTags.page('about-us'), 'page:about-us'],
    [cacheTags.blog(), 'blog'],
    [cacheTags.blogPost('how-we-test'), 'blog-post:how-we-test'],
    [cacheTags.blogCategory('news'), 'blog-category:news'],
    [cacheTags.faqs(), 'faqs'],
    [cacheTags.ads(), 'ads'],
    [cacheTags.seo(), 'seo'],
  ])('builds %s', (tag, expected) => {
    expect(tag).toBe(expected);
  });

  it('knows every tag it builds', () => {
    const built = Object.values(cacheTags).map((build) => build('some-slug'));
    for (const tag of built) {
      expect(isKnownCacheTag(tag)).toBe(true);
    }
  });
});

describe('isKnownCacheTag', () => {
  it.each(['everything', 'game', 'game:', 'game:Not A Slug', 'player:abc', 'settings:x', ':games'])(
    'refuses %j',
    (tag) => {
      expect(isKnownCacheTag(tag)).toBe(false);
    },
  );
});
