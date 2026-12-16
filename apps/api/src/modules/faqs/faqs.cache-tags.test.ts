import { describe, expect, it } from 'vitest';

import { tagsForFaqChange } from './faqs.cache-tags.js';

describe('tagsForFaqChange', () => {
  it('refreshes a public game’s page and nothing for a game the public cannot see', () => {
    expect(tagsForFaqChange({ kind: 'game', slug: 'moon-run', isPublic: true })).toEqual([
      'game:moon-run',
    ]);
    expect(tagsForFaqChange({ kind: 'game', slug: 'moon-run', isPublic: false })).toEqual([]);
  });

  it('refreshes a visible category’s page and nothing for a hidden one', () => {
    expect(tagsForFaqChange({ kind: 'category', slug: 'puzzle', isVisible: true })).toEqual([
      'category:puzzle',
    ]);
    expect(tagsForFaqChange({ kind: 'category', slug: 'puzzle', isVisible: false })).toEqual([]);
  });

  it('refreshes nothing for a place that is gone', () => {
    expect(tagsForFaqChange({ kind: 'gone' })).toEqual([]);
  });

  it('refreshes the FAQ page for the site and developer groups', () => {
    expect(tagsForFaqChange({ kind: 'site' })).toEqual(['faqs']);
  });
});
