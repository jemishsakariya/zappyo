/**
 * The public category service (decision BE-0014): the visible tree and one category's page. A hidden or
 * deleted category, or one under a hidden parent, answers `404` like an unknown slug.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { PublicCategory, PublicCategoryListItem } from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import {
  publicTreeOf,
  toPublicCategory,
  toPublicCategoryListItem,
} from './categories.public-mapper.js';
import type { PublicCategoriesRepository } from './categories.public-repository.js';

export interface PublicCategoriesDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  repository: PublicCategoriesRepository;
}

export interface PublicCategoriesService {
  /** Every visible category in tree order. */
  listTree(): Promise<PublicCategoryListItem[]>;
  getBySlug(slug: string): Promise<PublicCategory>;
  /** Every visible category in tree order, with its id (for the homepage sections that point at one). */
  listTreeWithIds(): Promise<Array<{ id: string; category: PublicCategoryListItem }>>;
}

export function createPublicCategoriesService({
  database,
  publicUrls,
  repository,
}: PublicCategoriesDependencies): PublicCategoriesService {
  return {
    async listTree() {
      const tree = publicTreeOf(await repository.findVisible(database));
      return tree.map((entry) => toPublicCategoryListItem(entry, publicUrls));
    },

    async listTreeWithIds() {
      const tree = publicTreeOf(await repository.findVisible(database));
      return tree.map((entry) => ({
        id: entry.row.id,
        category: toPublicCategoryListItem(entry, publicUrls),
      }));
    },

    async getBySlug(slug) {
      const tree = publicTreeOf(await repository.findVisible(database));
      const entry = tree.find((item) => item.row.slug === slug);
      const page =
        entry === undefined ? null : await repository.findPageContent(database, entry.row.id);
      if (entry === undefined || page === null) {
        throw new NotFoundError('NOT_FOUND', 'This category does not exist.');
      }
      return toPublicCategory(entry, page, tree, publicUrls);
    },
  };
}
