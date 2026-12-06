/** Turns category rows into the admin contract (`AdminCategory`). */
import type { AdminCategory } from '@zappyo/validation';

import type { CategoryRow } from './categories.repository.js';

export function toAdminCategory(row: CategoryRow, depth: number): AdminCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    parentId: row.parentId,
    depth,
    descriptionHtml: row.descriptionHtml,
    iconMediaId: row.iconMediaId,
    bannerMediaId: row.bannerMediaId,
    colorHue: row.colorHue,
    isVisible: row.isVisible,
    isFeatured: row.isFeatured,
    isIndexable: row.isIndexable,
    sortOrder: row.sortOrder,
    gamesCount: Number(row.gamesCount),
    allGamesCount: row._count.games,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What the audit log keeps of a category. */
export function auditSnapshot(row: CategoryRow): Record<string, unknown> {
  return {
    slug: row.slug,
    name: row.name,
    parentId: row.parentId,
    iconMediaId: row.iconMediaId,
    bannerMediaId: row.bannerMediaId,
    colorHue: row.colorHue,
    isVisible: row.isVisible,
    isFeatured: row.isFeatured,
    isIndexable: row.isIndexable,
    sortOrder: row.sortOrder,
  };
}
