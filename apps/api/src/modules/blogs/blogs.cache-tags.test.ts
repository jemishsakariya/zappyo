import { describe, expect, it } from 'vitest';

import {
  tagsForBlogCategoryChange,
  tagsForBlogLabelChange,
  tagsForBlogPostChange,
} from './blogs.cache-tags.js';

const draft = { slug: 'hello', status: 'DRAFT', isIndexable: true, categorySlug: 'news' };
const published = { ...draft, status: 'PUBLISHED' };

describe('tagsForBlogPostChange', () => {
  it('refreshes nothing for a post the public never saw', () => {
    expect(tagsForBlogPostChange(null, draft)).toEqual([]);
    expect(tagsForBlogPostChange(draft, { ...draft, slug: 'other' })).toEqual([]);
  });

  it('refreshes the blog, the post, its category and seo when a post is published', () => {
    expect(tagsForBlogPostChange(draft, published)).toEqual([
      'blog',
      'blog-post:hello',
      'blog-category:news',
      'seo',
    ]);
  });

  it('leaves out seo for an edit that keeps the address, the switch and the category', () => {
    expect(tagsForBlogPostChange(published, published)).toEqual([
      'blog',
      'blog-post:hello',
      'blog-category:news',
    ]);
  });

  it('refreshes both categories when a public post moves', () => {
    expect(tagsForBlogPostChange(published, { ...published, categorySlug: 'guides' })).toEqual([
      'blog',
      'blog-post:hello',
      'blog-category:news',
      'blog-category:guides',
      'seo',
    ]);
  });
});

describe('tagsForBlogCategoryChange', () => {
  it('adds seo only when the address changes or goes', () => {
    expect(tagsForBlogCategoryChange(null, { slug: 'news' })).toEqual([
      'blog',
      'blog-category:news',
    ]);
    expect(tagsForBlogCategoryChange({ slug: 'news' }, { slug: 'news' })).toEqual([
      'blog',
      'blog-category:news',
    ]);
    expect(tagsForBlogCategoryChange({ slug: 'news' }, { slug: 'updates' })).toEqual([
      'blog',
      'blog-category:news',
      'blog-category:updates',
      'seo',
    ]);
    expect(tagsForBlogCategoryChange({ slug: 'news' }, null)).toContain('seo');
  });
});

describe('tagsForBlogLabelChange', () => {
  it('refreshes the blog tag, which every card and post page carries', () => {
    expect(tagsForBlogLabelChange()).toEqual(['blog']);
  });
});
