import { describe, expect, it } from 'vitest';

import {
  brokenLinkReasonText,
  editorLinkOf,
  linkFieldText,
  linkSourceEditorOf,
  metadataProblemText,
} from './seo-reports';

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

describe('the broken-links words and links', () => {
  it('names the reason and the text that holds the link', () => {
    expect(brokenLinkReasonText('NOT_FOUND')).toBe('Page not found');
    expect(brokenLinkReasonText('UNPUBLISHED')).toBe('Page not public');
    expect(linkFieldText('tipsHtml')).toBe('Tips and tricks');
    expect(linkFieldText('descriptionHtml')).toBe('Description');
    expect(linkFieldText('faq:f1')).toBe('An FAQ answer');
    expect(linkFieldText('somethingElse')).toBe('somethingElse');
  });

  it('links to the tab, editor or FAQ screen that holds the text', () => {
    const source = (
      entityType: Parameters<typeof linkSourceEditorOf>[0]['entityType'],
      field: string,
    ) => linkSourceEditorOf({ entityType, entityId: 'id-1', name: 'Name', field });
    expect(source('GAME', 'longDescriptionHtml')).toBe('/games/id-1/basic');
    expect(source('GAME', 'featuresHtml')).toBe('/games/id-1/content');
    expect(source('GAME', 'faq:f1')).toBe('/games/id-1/content');
    expect(source('CATEGORY', 'faq:f1')).toBe('/categories/id-1');
    expect(source('COLLECTION', 'descriptionHtml')).toBe('/collections/id-1');
    expect(source('BLOG_POST', 'contentHtml')).toBe('/blog/posts/id-1');
    expect(source('STATIC_ROUTE', 'faq:f1')).toBe('/faqs');
    expect(
      linkSourceEditorOf({ entityType: 'GAME', entityId: 'id-1', name: null, field: 'tipsHtml' }),
    ).toBeNull();
  });
});
