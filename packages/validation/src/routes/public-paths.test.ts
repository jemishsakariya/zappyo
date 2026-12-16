import { describe, expect, it } from 'vitest';

import { isReservedBlogPostSlug, isReservedSlug, publicPaths } from './public-paths.js';

describe('public paths', () => {
  it('build the website’s paths, slugs encoded', () => {
    expect(publicPaths.home()).toBe('/');
    expect(publicPaths.game('space-race')).toBe('/games/space-race');
    expect(publicPaths.category('a b')).toBe('/category/a%20b');
    expect(publicPaths.blogCategory('news')).toBe('/blog/category/news');
    expect(publicPaths.cmsPage('about-us')).toBe('/about-us');
  });

  it('reserve the website’s own first-level paths, the admin and preview paths, in any case', () => {
    expect(isReservedSlug('games')).toBe(true);
    expect(isReservedSlug('Admin')).toBe(true);
    expect(isReservedSlug('preview')).toBe(true);
    expect(isReservedSlug('about-us')).toBe(false);
  });

  it('keep blog post slugs off the blog’s own sub-paths', () => {
    expect(isReservedBlogPostSlug('category')).toBe(true);
    expect(isReservedBlogPostSlug('page')).toBe(true);
    expect(isReservedBlogPostSlug('my-first-post')).toBe(false);
  });
});
