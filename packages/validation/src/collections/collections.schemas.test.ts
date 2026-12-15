import { describe, expect, it } from 'vitest';

import {
  COLLECTION_MAX_GAMES,
  CreateCollectionBodySchema,
  ListCollectionsQuerySchema,
  ReplaceCollectionGamesBodySchema,
  UpdateCollectionBodySchema,
} from './collections.schemas.js';

const UPDATED_AT = '2026-12-15T10:00:00.000Z';

function id(index: number): string {
  return `01a279cd-0000-7000-8000-${index.toString().padStart(12, '0')}`;
}

describe('CreateCollectionBodySchema', () => {
  it('starts as a draft with no cover or description', () => {
    expect(CreateCollectionBodySchema.parse({ title: ' Best racing ' })).toEqual({
      title: 'Best racing',
      descriptionHtml: '',
      coverMediaId: null,
      status: 'DRAFT',
      isIndexable: true,
    });
  });

  it('refuses an empty title, an unknown status and unknown fields', () => {
    expect(CreateCollectionBodySchema.safeParse({ title: '  ' }).success).toBe(false);
    expect(CreateCollectionBodySchema.safeParse({ title: 'A', status: 'SCHEDULED' }).success).toBe(
      false,
    );
    expect(CreateCollectionBodySchema.safeParse({ title: 'A', sortOrder: 1 }).success).toBe(false);
  });
});

describe('UpdateCollectionBodySchema', () => {
  it('needs the loaded updatedAt and at least one change', () => {
    expect(UpdateCollectionBodySchema.safeParse({ updatedAt: UPDATED_AT }).success).toBe(false);
    expect(UpdateCollectionBodySchema.safeParse({ status: 'PUBLISHED' }).success).toBe(false);
    expect(
      UpdateCollectionBodySchema.safeParse({ status: 'PUBLISHED', updatedAt: UPDATED_AT }).success,
    ).toBe(true);
  });
});

describe('ReplaceCollectionGamesBodySchema', () => {
  it('accepts an empty list and the largest one', () => {
    const largest = Array.from({ length: COLLECTION_MAX_GAMES }, (_, index) => id(index));

    expect(
      ReplaceCollectionGamesBodySchema.safeParse({ gameIds: [], updatedAt: UPDATED_AT }).success,
    ).toBe(true);
    expect(
      ReplaceCollectionGamesBodySchema.safeParse({ gameIds: largest, updatedAt: UPDATED_AT })
        .success,
    ).toBe(true);
  });

  it('refuses one game too many and a game listed twice', () => {
    const tooMany = Array.from({ length: COLLECTION_MAX_GAMES + 1 }, (_, index) => id(index));

    expect(
      ReplaceCollectionGamesBodySchema.safeParse({ gameIds: tooMany, updatedAt: UPDATED_AT })
        .success,
    ).toBe(false);
    expect(
      ReplaceCollectionGamesBodySchema.safeParse({ gameIds: [id(1), id(1)], updatedAt: UPDATED_AT })
        .success,
    ).toBe(false);
  });
});

describe('ListCollectionsQuerySchema', () => {
  it('lists the most recently changed first by default', () => {
    expect(ListCollectionsQuerySchema.parse({})).toMatchObject({ sort: '-updatedAt', page: 1 });
  });

  it('filters by status and refuses unknown sorts', () => {
    expect(ListCollectionsQuerySchema.parse({ status: 'DRAFT' }).status).toBe('DRAFT');
    expect(ListCollectionsQuerySchema.safeParse({ sort: 'gamesCount' }).success).toBe(false);
  });
});
