/**
 * The public tag service (decision BE-0014): visible tags with the number of public games, and one tag. A
 * hidden or deleted tag answers `404` like an unknown slug. Only this file decides what the public sees of a
 * tag (`toPublicTag`).
 */
import type { DatabaseClient } from '@zappyo/database';
import type {
  ListPublicTagsQuery,
  PaginationMeta,
  PublicTag,
  PublicTagPage,
} from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { tagSubject, type SeoResolver } from '../seo/index.js';
import type { PublicTagRow, PublicTagsRepository } from './tags.public-repository.js';

export function toPublicTag(row: PublicTagRow): PublicTag {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    isIndexable: row.isIndexable,
    gamesCount: Number(row.gamesCount),
  };
}

export interface PublicTagsDependencies {
  database: DatabaseClient;
  repository: PublicTagsRepository;
  /** Gives the tag page its `seo` block (P4-BE-02). */
  seo: Pick<SeoResolver, 'forItem' | 'settings'>;
}

export interface PublicTagsService {
  list(query: ListPublicTagsQuery): Promise<{ data: PublicTag[]; meta: PaginationMeta }>;
  /** The tag page, with its `seo` block. */
  getBySlug(slug: string): Promise<PublicTagPage>;
}

export function createPublicTagsService({
  database,
  repository,
  seo,
}: PublicTagsDependencies): PublicTagsService {
  return {
    async list({ page, pageSize, sort, category }) {
      const window = { skip: (page - 1) * pageSize, take: pageSize };
      const { rows, total } =
        category === undefined
          ? await repository.findPage(database, sort, window)
          : await repository.findPageInCategory(database, category, sort, window);
      return {
        data: rows.map(toPublicTag),
        meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      };
    },

    async getBySlug(slug) {
      const row = await repository.findBySlug(database, slug);
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', 'This tag does not exist.');
      }
      const tag = toPublicTag(row);
      const subject = tagSubject({ ...tag, isVisible: true }, await seo.settings());
      return {
        ...tag,
        seo: await seo.forItem({ entityType: 'TAG', entityId: row.id }, subject),
      };
    },
  };
}
