import { PublicCategorySchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  publicTreeOf,
  toPublicCategory,
  toPublicCategoryListItem,
} from './categories.public-mapper.js';
import type { PublicCategoryRow } from './categories.public-repository.js';

/** A real id: the page's own id is public and checked as one (decision 0030). */
const LEAF_ID = '0190f0f0-0000-7000-8000-00000000000c';

const publicUrls = { media: (key: string) => `https://assets.example.com/${key}` };

function row(id: string, parentId: string | null, change: Partial<PublicCategoryRow> = {}) {
  return {
    id,
    slug: `slug-${id}`,
    name: `Name ${id}`,
    parentId,
    sortOrder: 0,
    colorHue: null,
    isFeatured: false,
    isIndexable: true,
    gamesCount: 3n,
    iconMedia: null,
    ...change,
  } satisfies PublicCategoryRow;
}

/** Internal fields that must never be public. */
const INTERNAL_FIELDS = [
  'id',
  'parentId',
  'sortOrder',
  'isVisible',
  'deletedAt',
  'iconMediaId',
  'bannerMediaId',
  'variants',
  'status',
  'storagePrefix',
  'allGamesCount',
  'createdAt',
  'updatedAt',
];

describe('the public category tree', () => {
  it('orders parents before children and leaves out a category whose parent is not visible', () => {
    // "c" sits under "hidden", which the repository did not return because it is hidden.
    const rows = [
      row('b', 'a', { sortOrder: 1 }),
      row('a', null),
      row('d', 'a', { sortOrder: 0 }),
      row('c', 'hidden'),
    ];
    const tree = publicTreeOf(rows);
    expect(tree.map((entry) => [entry.row.id, entry.depth, entry.parent?.id ?? null])).toEqual([
      ['a', 1, null],
      ['d', 2, 'a'],
      ['b', 2, 'a'],
    ]);
  });

  it('gives a list item with its parent slug, count and processed icon only', () => {
    const icon = {
      status: 'READY' as const,
      variants: [{ format: 'webp', width: 64, height: 64, sizeBytes: 9, key: 'media/i.webp' }],
    };
    const [top, child] = publicTreeOf([
      row('a', null, { iconMedia: icon, colorHue: 30, isFeatured: true }),
      row('b', 'a', { iconMedia: { ...icon, status: 'PROCESSING' as const } }),
    ]);
    if (top === undefined || child === undefined) {
      throw new Error('The tree lost a category.');
    }
    expect(toPublicCategoryListItem(top, publicUrls)).toEqual({
      slug: 'slug-a',
      name: 'Name a',
      parentSlug: null,
      depth: 1,
      colorHue: 30,
      iconUrl: 'https://assets.example.com/media/i.webp',
      isFeatured: true,
      isIndexable: true,
      gamesCount: 3,
    });
    expect(toPublicCategoryListItem(child, publicUrls)).toMatchObject({
      parentSlug: 'slug-a',
      depth: 2,
      iconUrl: null,
    });
  });

  it('gives the page with its parents top first and no internal field', () => {
    const tree = publicTreeOf([row('a', null), row('b', 'a'), row(LEAF_ID, 'b')]);
    const leaf = tree.find((entry) => entry.row.id === LEAF_ID);
    if (leaf === undefined) {
      throw new Error('The tree lost a category.');
    }
    const page = toPublicCategory(
      leaf,
      { descriptionHtml: '<p>Hi.</p>', bannerMedia: null },
      tree,
      publicUrls,
    );
    expect(page.ancestors).toEqual([
      { slug: 'slug-a', name: 'Name a' },
      { slug: 'slug-b', name: 'Name b' },
    ]);
    expect(PublicCategorySchema.parse(page)).toEqual(page);
    // The category's own id is public since Phase 7 (`category_view` names it, decision 0030); no other.
    const { id: ownId, ...rest } = page;
    expect(ownId).toBe(LEAF_ID);
    const keys = new Set(Object.keys(rest));
    expect(INTERNAL_FIELDS.filter((field) => keys.has(field))).toEqual([]);
  });
});
