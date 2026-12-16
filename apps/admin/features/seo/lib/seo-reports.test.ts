import { describe, expect, it } from 'vitest';

import { editorLinkOf, metadataProblemText } from './seo-reports';

describe('metadataProblemText', () => {
  it('says what is wrong in plain words', () => {
    expect(metadataProblemText('title', 'TOO_LONG')).toBe('Meta title longer than 60 characters');
    expect(metadataProblemText('description', 'MISSING')).toBe('No meta description');
    expect(metadataProblemText('description', 'TOO_LONG')).toBe(
      'Meta description longer than 155 characters',
    );
    expect(metadataProblemText('socialImage', 'MISSING')).toBe('No image when shared');
  });

  it('shows a field it does not know as it is', () => {
    expect(metadataProblemText('contentHtml', 'MISSING')).toBe('contentHtml');
  });
});

describe('editorLinkOf', () => {
  const row = (entityType: Parameters<typeof editorLinkOf>[0]['entityType']) =>
    editorLinkOf({ entityType, entityId: 'id-1', name: 'Name' });

  it('links each item to the screen where its SEO fields are edited', () => {
    expect(row('GAME')).toBe('/games/id-1/seo');
    expect(row('CATEGORY')).toBe('/categories/id-1');
    expect(row('TAG')).toBe('/tags?edit=id-1');
    expect(row('COLLECTION')).toBe('/collections/id-1');
    expect(row('CONTENT_PAGE')).toBe('/pages/id-1');
    expect(row('BLOG_POST')).toBe('/blog/posts/id-1');
  });

  it('gives no link for a fixed page or an item that is gone', () => {
    expect(row('STATIC_ROUTE')).toBeNull();
    expect(editorLinkOf({ entityType: 'GAME', entityId: 'id-1', name: null })).toBeNull();
  });
});
