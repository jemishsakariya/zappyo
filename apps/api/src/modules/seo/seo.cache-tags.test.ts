import { describe, expect, it } from 'vitest';

import { cachedReadGroupsFor, CACHED_READS } from '../../common/cache/cached-reads.js';
import { tagsForRedirectChange, tagsForSeoSave } from './seo.cache-tags.js';

describe('tagsForSeoSave', () => {
  it('refreshes the fixed pages through the seo tag', () => {
    expect(
      tagsForSeoSave({
        entityType: 'STATIC_ROUTE',
        slug: null,
        isPublished: true,
        indexChanged: false,
      }),
    ).toEqual(['seo']);
  });

  it('leaves a game’s page tag to runGameChange, and adds the sitemap when the index changed', () => {
    const game = { entityType: 'GAME', slug: 'car-racing', isPublished: true } as const;
    expect(tagsForSeoSave({ ...game, indexChanged: false })).toEqual([]);
    expect(tagsForSeoSave({ ...game, indexChanged: true })).toEqual(['seo']);
  });

  it('refreshes a published item’s page, and its list and the sitemap when the index changed', () => {
    const category = { entityType: 'CATEGORY', slug: 'racing', isPublished: true } as const;
    expect(tagsForSeoSave({ ...category, indexChanged: false })).toEqual(['category:racing']);
    expect(tagsForSeoSave({ ...category, indexChanged: true })).toEqual([
      'category:racing',
      'categories',
      'seo',
    ]);
    expect(
      tagsForSeoSave({ entityType: 'TAG', slug: 'cars', isPublished: true, indexChanged: true }),
    ).toEqual(['tag:cars', 'tags', 'seo']);
    expect(
      tagsForSeoSave({
        entityType: 'COLLECTION',
        slug: 'best',
        isPublished: true,
        indexChanged: false,
      }),
    ).toEqual(['collection:best']);
    expect(
      tagsForSeoSave({
        entityType: 'CONTENT_PAGE',
        slug: 'about',
        isPublished: true,
        indexChanged: true,
      }),
    ).toEqual(['page:about', 'seo']);
    expect(
      tagsForSeoSave({
        entityType: 'BLOG_POST',
        slug: 'news',
        isPublished: true,
        indexChanged: false,
      }),
    ).toEqual(['blog-post:news']);
  });

  it('refreshes nothing the public cannot see, except the sitemap when the index changed', () => {
    const draft = { entityType: 'COLLECTION', slug: 'draft', isPublished: false } as const;
    expect(tagsForSeoSave({ ...draft, indexChanged: false })).toEqual([]);
    expect(tagsForSeoSave({ ...draft, indexChanged: true })).toEqual(['seo']);
  });
});

describe('tagsForRedirectChange', () => {
  it('refreshes seo, which also makes the API’s cached redirect lookups stale', () => {
    expect(tagsForRedirectChange()).toEqual(['seo']);
    expect(cachedReadGroupsFor(tagsForRedirectChange())).toContain(CACHED_READS.redirects.group);
  });
});
