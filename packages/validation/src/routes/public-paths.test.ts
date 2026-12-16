import { describe, expect, it } from 'vitest';

import {
  isReservedBlogPostSlug,
  isReservedSlug,
  matchPublicPath,
  publicPaths,
} from './public-paths.js';

describe('public paths', () => {
  it('build the website’s paths, slugs encoded', () => {
    expect(publicPaths.home()).toBe('/');
    expect(publicPaths.game('space-race')).toBe('/games/space-race');
    expect(publicPaths.category('a b')).toBe('/category/a%20b');
    expect(publicPaths.blogCategory('news')).toBe('/blog/category/news');
    expect(publicPaths.cmsPage('about-us')).toBe('/about-us');
    expect(publicPaths.previewPage('p1')).toBe('/preview/pages/p1');
    expect(publicPaths.previewBlogPost('b1')).toBe('/preview/blog/posts/b1');
    expect(matchPublicPath(publicPaths.previewPage('p1'))).toBeNull();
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

describe('matchPublicPath', () => {
  it.each([
    ['/', { kind: 'fixed' }],
    ['/games', { kind: 'fixed' }],
    ['/login', { kind: 'fixed' }],
    ['/games/space-race', { kind: 'game', slug: 'space-race' }],
    ['/category/racing', { kind: 'category', slug: 'racing' }],
    ['/tag/cars', { kind: 'tag', slug: 'cars' }],
    ['/collection/best', { kind: 'collection', slug: 'best' }],
    ['/blog/news-1', { kind: 'blogPost', slug: 'news-1' }],
    ['/blog/category/news', { kind: 'blogCategory', slug: 'news' }],
    ['/about-us', { kind: 'cmsPage', slug: 'about-us' }],
    ['/category/a%20b', { kind: 'category', slug: 'a b' }],
  ])('reads %s', (path, match) => {
    expect(matchPublicPath(path)).toEqual(match);
  });

  it.each(['/games/a/b', '/blog/page', '/old//page', '/x/y', '/games/%E0%A4%A', '/blog/category'])(
    'gives no page for %s',
    (path) => {
      expect(matchPublicPath(path)).toBeNull();
    },
  );

  it('reads back every path publicPaths writes', () => {
    expect(matchPublicPath(publicPaths.game('x'))).toEqual({ kind: 'game', slug: 'x' });
    expect(matchPublicPath(publicPaths.blogCategory('y'))).toEqual({
      kind: 'blogCategory',
      slug: 'y',
    });
    expect(matchPublicPath(publicPaths.cmsPage('z'))).toEqual({ kind: 'cmsPage', slug: 'z' });
  });
});
