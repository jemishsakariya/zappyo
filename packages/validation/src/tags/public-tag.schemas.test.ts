import { describe, expect, it } from 'vitest';

import { ListPublicTagsQuerySchema } from './public-tag.schemas.js';

describe('ListPublicTagsQuerySchema', () => {
  it('lists the most used tags first by default', () => {
    expect(ListPublicTagsQuerySchema.parse({})).toMatchObject({ sort: '-gamesCount' });
  });

  it('accepts a category slug and a name sort', () => {
    const query = ListPublicTagsQuerySchema.parse({ category: 'puzzle', sort: 'name' });

    expect(query).toMatchObject({ category: 'puzzle', sort: 'name' });
  });

  it('refuses a sort it does not know', () => {
    expect(ListPublicTagsQuerySchema.safeParse({ sort: 'createdAt' }).success).toBe(false);
  });

  it('refuses a category that is not a slug', () => {
    expect(ListPublicTagsQuerySchema.safeParse({ category: 'Not A Slug' }).success).toBe(false);
  });
});
