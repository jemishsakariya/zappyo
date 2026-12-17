import { describe, expect, it } from 'vitest';

import { checkContract, type ContractCase } from '../../test/contract-checks.js';
import {
  CreateCategoryBodySchema,
  DeleteCategoryQuerySchema,
  MergeCategoryBodySchema,
  ReorderCategoriesBodySchema,
  UpdateCategoryBodySchema,
} from './categories.schemas.js';
import { PublicCategorySchema } from './public-category.schemas.js';

const ID_A = '0190f0f0-0000-7000-8000-00000000000a';
const ID_B = '0190f0f0-0000-7000-8000-00000000000b';
const LOADED_AT = '2026-12-06T10:00:00.000Z';

const CASES: ContractCase[] = [
  {
    name: 'create',
    schema: CreateCategoryBodySchema,
    valid: { name: 'Puzzle' },
    longField: 'name',
  },
  {
    name: 'update',
    schema: UpdateCategoryBodySchema,
    valid: { descriptionHtml: '<p>Think.</p>', updatedAt: LOADED_AT },
    longField: 'descriptionHtml',
  },
  {
    name: 'reorder',
    schema: ReorderCategoriesBodySchema,
    valid: { parentId: null, orderedIds: [ID_A, ID_B] },
  },
  { name: 'merge', schema: MergeCategoryBodySchema, valid: { targetCategoryId: ID_A } },
];

describe('category contracts', () => {
  it.each(CASES)(
    '$name: accepts a valid body and refuses unknown keys and over-long text',
    (contract) => {
      checkContract(contract);
    },
  );

  it('fills the defaults of a new category', () => {
    expect(CreateCategoryBodySchema.parse({ name: ' Puzzle ' })).toEqual({
      name: 'Puzzle',
      parentId: null,
      descriptionHtml: '',
      iconMediaId: null,
      bannerMediaId: null,
      colorHue: null,
      isVisible: true,
      isFeatured: false,
      isIndexable: true,
    });
  });

  it('refuses a bad slug, a hue outside 0 to 359 and an edit with nothing to change', () => {
    expect(CreateCategoryBodySchema.safeParse({ name: 'P', slug: 'Not A Slug' }).success).toBe(
      false,
    );
    expect(CreateCategoryBodySchema.safeParse({ name: 'P', colorHue: 360 }).success).toBe(false);
    expect(UpdateCategoryBodySchema.safeParse({ updatedAt: LOADED_AT }).success).toBe(false);
  });

  it('refuses a reorder that names a category twice', () => {
    expect(
      ReorderCategoriesBodySchema.safeParse({ parentId: null, orderedIds: [ID_A, ID_A] }).success,
    ).toBe(false);
  });

  it('takes the delete target from the query string', () => {
    expect(DeleteCategoryQuerySchema.parse({})).toEqual({});
    expect(DeleteCategoryQuerySchema.safeParse({ targetCategoryId: 'x' }).success).toBe(false);
  });
});

describe('the public category page', () => {
  const page = {
    id: ID_A,
    slug: 'racing',
    name: 'Racing',
    parentSlug: null,
    depth: 1,
    colorHue: null,
    iconUrl: null,
    isFeatured: false,
    isIndexable: true,
    gamesCount: 3,
    descriptionHtml: '',
    bannerUrl: null,
    ancestors: [],
    seo: null,
    faqs: [],
  };

  it('gives the id `category_view` names, and reads an older answer without it as none', () => {
    expect(PublicCategorySchema.parse(page).id).toBe(page.id);
    const { id: _id, ...withoutId } = page;
    expect(PublicCategorySchema.parse(withoutId).id).toBeNull();
    expect(PublicCategorySchema.safeParse({ ...page, id: 'racing' }).success).toBe(false);
  });
});
