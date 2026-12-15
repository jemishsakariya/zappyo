import type { PublicCategoryListItem } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { logServerWarning } from '@/lib/server-log';
import { listCategories } from '@/services/categories.service';

import { loadSidebarCategories, sidebarCategoriesFrom } from './sidebar-categories';

vi.mock('@/services/categories.service', () => ({ listCategories: vi.fn() }));
vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));

function category(overrides: Partial<PublicCategoryListItem>): PublicCategoryListItem {
  return {
    slug: 'racing',
    name: 'Racing',
    parentSlug: null,
    depth: 1,
    colorHue: 60,
    iconUrl: null,
    isFeatured: false,
    isIndexable: true,
    gamesCount: 15,
    ...overrides,
  };
}

const TREE = [
  category({ slug: 'racing', name: 'Racing' }),
  category({ slug: 'drift', name: 'Drift', parentSlug: 'racing', depth: 2, gamesCount: 4 }),
  category({ slug: 'puzzle', name: 'Puzzle', colorHue: null, gamesCount: 0 }),
];

describe('sidebarCategoriesFrom', () => {
  it('keeps the top-level categories in tree order, with their links and counts', () => {
    expect(sidebarCategoriesFrom(TREE)).toEqual([
      { name: 'Racing', href: '/category/racing', colorHue: 60, gamesCount: 15 },
      { name: 'Puzzle', href: '/category/puzzle', colorHue: null, gamesCount: 0 },
    ]);
  });
});

describe('loadSidebarCategories', () => {
  it('reads the category tree', async () => {
    vi.mocked(listCategories).mockResolvedValue(TREE);
    expect((await loadSidebarCategories()).map((item) => item.name)).toEqual(['Racing', 'Puzzle']);
  });

  it('leaves the group out, and logs, when the API cannot answer', async () => {
    vi.mocked(listCategories).mockRejectedValue(new Error('API down'));
    expect(await loadSidebarCategories()).toEqual([]);
    expect(logServerWarning).toHaveBeenCalledWith('The sidebar categories could not be loaded.', {
      error: 'API down',
    });
  });
});
