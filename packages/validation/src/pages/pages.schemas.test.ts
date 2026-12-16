import { describe, expect, it } from 'vitest';

import {
  CreatePageBodySchema,
  PAGE_CONTENT_JSON_MAX_LENGTH,
  PublishPageBodySchema,
  UpdatePageBodySchema,
} from './pages.schemas.js';

const UPDATED_AT = '2026-12-16T10:00:00.000Z';

describe('CreatePageBodySchema', () => {
  it('starts with empty content, off both menus and indexable', () => {
    expect(CreatePageBodySchema.parse({ title: ' About us ' })).toEqual({
      title: 'About us',
      contentJson: null,
      contentHtml: '',
      showInHeader: false,
      showInFooter: false,
      isIndexable: true,
    });
  });

  it.each(['games', 'category', 'api', 'blog', 'admin', 'preview', 'Games'])(
    'refuses the reserved slug %s',
    (slug) => {
      expect(CreatePageBodySchema.safeParse({ title: 'A', slug }).success).toBe(false);
    },
  );

  it('accepts a free slug and refuses a malformed one', () => {
    expect(CreatePageBodySchema.safeParse({ title: 'A', slug: 'about-us' }).success).toBe(true);
    expect(CreatePageBodySchema.safeParse({ title: 'A', slug: 'About Us' }).success).toBe(false);
  });

  it('refuses a status, unknown fields and a document that is too long', () => {
    expect(CreatePageBodySchema.safeParse({ title: 'A', status: 'PUBLISHED' }).success).toBe(false);
    const huge = { text: 'x'.repeat(PAGE_CONTENT_JSON_MAX_LENGTH) };
    expect(CreatePageBodySchema.safeParse({ title: 'A', contentJson: huge }).success).toBe(false);
    expect(
      CreatePageBodySchema.safeParse({ title: 'A', contentJson: { type: 'doc' } }).success,
    ).toBe(true);
  });
});

describe('UpdatePageBodySchema', () => {
  it('needs a change besides the loaded updatedAt', () => {
    expect(UpdatePageBodySchema.safeParse({ updatedAt: UPDATED_AT }).success).toBe(false);
    expect(UpdatePageBodySchema.safeParse({ updatedAt: UPDATED_AT, title: 'B' }).success).toBe(
      true,
    );
  });

  it('may clear the legal review mark but never set it', () => {
    const body = { updatedAt: UPDATED_AT };
    expect(UpdatePageBodySchema.safeParse({ ...body, needsLegalReview: false }).success).toBe(true);
    expect(UpdatePageBodySchema.safeParse({ ...body, needsLegalReview: true }).success).toBe(false);
  });

  it('refuses a reserved slug', () => {
    expect(UpdatePageBodySchema.safeParse({ updatedAt: UPDATED_AT, slug: 'search' }).success).toBe(
      false,
    );
  });
});

describe('PublishPageBodySchema', () => {
  it('does not confirm a pending legal review unless asked', () => {
    expect(PublishPageBodySchema.parse({ updatedAt: UPDATED_AT })).toEqual({
      updatedAt: UPDATED_AT,
      confirmLegalReviewPending: false,
    });
  });
});
