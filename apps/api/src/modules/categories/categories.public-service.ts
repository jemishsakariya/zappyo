/**
 * The public category service (decision BE-0014): the visible tree and one category's page. A hidden or
 * deleted category, or one under a hidden parent, answers `404` like an unknown slug.
 *
 * The visible tree with its counts is kept in Redis for 10 minutes (`CACHED_READS.categories`, BE-0019);
 * every change tagged `categories` makes it stale.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  PublicCategoryListItemSchema,
  type PublicCategory,
  type PublicCategoryListItem,
} from '@zappyo/validation';
import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { NotFoundError } from '../../common/errors/index.js';
import type { PublicFaqs } from '../faqs/index.js';
import { categorySubject, type SeoResolver } from '../seo/index.js';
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
  cache: Pick<Cache, 'getOrLoad'>;
  /** Gives the category page its `seo` block (P4-BE-02). */
  seo: Pick<SeoResolver, 'forItem' | 'settings'>;
  /** Gives the category page its FAQ groups (P4-BE-10). */
  faqs: Pick<PublicFaqs, 'forCategory'>;
}

const TreeWithIdsSchema = z.array(
  z.object({ id: z.string(), category: PublicCategoryListItemSchema }),
);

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
  cache,
  seo,
  faqs,
}: PublicCategoriesDependencies): PublicCategoriesService {
  const { name, group, ttlSeconds } = CACHED_READS.categories;

  function listTreeWithIds(): Promise<Array<{ id: string; category: PublicCategoryListItem }>> {
    return cache.getOrLoad(name, { ttlSeconds, group, schema: TreeWithIdsSchema }, async () => {
      const tree = publicTreeOf(await repository.findVisible(database));
      return tree.map((entry) => ({
        id: entry.row.id,
        category: toPublicCategoryListItem(entry, publicUrls),
      }));
    });
  }

  return {
    async listTree() {
      return (await listTreeWithIds()).map((entry) => entry.category);
    },

    listTreeWithIds,

    async getBySlug(slug) {
      const tree = publicTreeOf(await repository.findVisible(database));
      const entry = tree.find((item) => item.row.slug === slug);
      const page =
        entry === undefined ? null : await repository.findPageContent(database, entry.row.id);
      if (entry === undefined || page === null) {
        throw new NotFoundError('NOT_FOUND', 'This category does not exist.');
      }
      const category = toPublicCategory(entry, page, tree, publicUrls);
      const subject = categorySubject({ ...category, isVisible: true }, await seo.settings());
      const [seoBlock, faqGroups] = await Promise.all([
        seo.forItem({ entityType: 'CATEGORY', entityId: entry.row.id }, subject),
        faqs.forCategory(entry.row.id),
      ]);
      return { ...category, seo: seoBlock, faqs: faqGroups };
    },
  };
}
