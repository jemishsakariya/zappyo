import type { AdminCategory } from '@zappyo/validation';

/** Sample categories for the categories tests. */

export function sampleCategory(overrides: Partial<AdminCategory> = {}): AdminCategory {
  const id = overrides.id ?? 'action';
  return {
    id,
    slug: id,
    name: 'Action',
    parentId: null,
    depth: 1,
    descriptionHtml: '',
    iconMediaId: null,
    bannerMediaId: null,
    icon: null,
    banner: null,
    colorHue: null,
    isVisible: true,
    isFeatured: false,
    isIndexable: true,
    sortOrder: 0,
    gamesCount: 0,
    allGamesCount: 0,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

/**
 * A small tree in tree order:
 * Action (Shooter, Platform), Puzzle, Racing (Cars).
 */
export function sampleCategoryTree(): AdminCategory[] {
  return [
    sampleCategory({
      id: 'action',
      name: 'Action',
      isFeatured: true,
      gamesCount: 9,
      allGamesCount: 12,
    }),
    sampleCategory({
      id: 'shooter',
      name: 'Shooter',
      parentId: 'action',
      depth: 2,
      gamesCount: 1,
      allGamesCount: 1,
    }),
    sampleCategory({
      id: 'platform',
      name: 'Platform',
      parentId: 'action',
      depth: 2,
      sortOrder: 1,
    }),
    sampleCategory({
      id: 'puzzle',
      name: 'Puzzle',
      sortOrder: 1,
      isVisible: false,
      gamesCount: 3,
      allGamesCount: 3,
    }),
    sampleCategory({ id: 'racing', name: 'Racing', sortOrder: 2 }),
    sampleCategory({ id: 'cars', name: 'Cars', parentId: 'racing', depth: 2 }),
  ];
}
