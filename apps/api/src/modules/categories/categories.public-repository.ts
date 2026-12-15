/**
 * The database reads behind the public category resources (decision BE-0014). Only visible categories that
 * are not in the bin, and only the columns the public mapper may show.
 */
import type { DatabaseClient } from '@zappyo/database';

import { VISIBLE_CATALOGUE_WHERE } from '../../common/catalogue/public-games.js';

const IMAGE_SELECT = { select: { status: true, variants: true } } as const;

const LIST_SELECT = {
  id: true,
  slug: true,
  name: true,
  parentId: true,
  sortOrder: true,
  colorHue: true,
  isFeatured: true,
  isIndexable: true,
  gamesCount: true,
  iconMedia: IMAGE_SELECT,
} as const;

async function findVisible(database: DatabaseClient) {
  return database.category.findMany({
    where: VISIBLE_CATALOGUE_WHERE,
    select: LIST_SELECT,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

async function findPageContent(database: DatabaseClient, categoryId: string) {
  return database.category.findFirst({
    where: { id: categoryId, ...VISIBLE_CATALOGUE_WHERE },
    select: { descriptionHtml: true, bannerMedia: IMAGE_SELECT },
  });
}

export type PublicCategoryRow = Awaited<ReturnType<typeof findVisible>>[number];
export type PublicCategoryPageRow = NonNullable<Awaited<ReturnType<typeof findPageContent>>>;

export interface PublicCategoriesRepository {
  /** Every visible category that is not in the bin (at most `CATEGORY_MAX_COUNT`). */
  findVisible(database: DatabaseClient): Promise<PublicCategoryRow[]>;
  /** The description and banner of a visible category, or `null`. */
  findPageContent(
    database: DatabaseClient,
    categoryId: string,
  ): Promise<PublicCategoryPageRow | null>;
}

export function createPublicCategoriesRepository(): PublicCategoriesRepository {
  return { findVisible, findPageContent };
}
