import { describe, expect, it } from 'vitest';

import { tagsForPageChange } from './pages.cache-tags.js';

const draft = { slug: 'about-us', status: 'DRAFT', isIndexable: true };
const published = { ...draft, status: 'PUBLISHED' };

describe('tagsForPageChange', () => {
  it('refreshes nothing for a page the public never saw', () => {
    expect(tagsForPageChange(null, draft)).toEqual([]);
    expect(tagsForPageChange(draft, { ...draft, slug: 'about' })).toEqual([]);
    expect(tagsForPageChange(draft, null)).toEqual([]);
  });

  it('refreshes the page, the list, the menus and the sitemap when a page is published', () => {
    expect(tagsForPageChange(draft, published)).toEqual([
      'pages',
      'page:about-us',
      'navigation',
      'seo',
    ]);
  });

  it('leaves out seo for an edit that keeps the address and the index switch', () => {
    expect(tagsForPageChange(published, published)).toEqual([
      'pages',
      'page:about-us',
      'navigation',
    ]);
  });

  it('refreshes both addresses and seo when a published page changes slug', () => {
    expect(tagsForPageChange(published, { ...published, slug: 'about' })).toEqual([
      'pages',
      'page:about-us',
      'page:about',
      'navigation',
      'seo',
    ]);
  });

  it('refreshes seo when a public page changes its index switch, or leaves', () => {
    expect(tagsForPageChange(published, { ...published, isIndexable: false })).toContain('seo');
    expect(tagsForPageChange(published, { ...published, status: 'UNPUBLISHED' })).toContain('seo');
    expect(tagsForPageChange(published, null)).toContain('seo');
  });

  it('refreshes settings when the developer terms appear or leave, since they open submissions', () => {
    const terms = { ...published, slug: 'developer-terms' };
    expect(tagsForPageChange({ ...terms, status: 'DRAFT' }, terms)).toContain('settings');
    expect(tagsForPageChange(terms, null)).toContain('settings');
    expect(tagsForPageChange(published, terms)).toContain('settings');
    expect(tagsForPageChange(terms, terms)).not.toContain('settings');
    expect(tagsForPageChange(draft, published)).not.toContain('settings');
  });
});
