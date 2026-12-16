/**
 * The public collection service (decision BE-0016): published collections, and inside them only the games
 * the public may see, in the admins' order. A draft, deleted or unknown collection answers `404`.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type {
  PaginationQuery,
  PublicCollectionListItem,
  PublicCollectionPage,
} from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { buildPaginationMeta, paginate, type Page } from '../../common/http/paginate.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import { collectionSubject, type SeoResolver } from '../seo/index.js';
import { toPublicCollectionListItem } from './collections.mapper.js';
import type { CollectionsRepository } from './collections.repository.js';

export interface PublicCollectionsDependencies {
  database: DatabaseClient;
  repository: CollectionsRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  /** The games module's public reads, which turn the ordered ids into tiles. */
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
  /** Gives the collection page its `seo` block (P4-BE-02). */
  seo: Pick<SeoResolver, 'forItem'>;
}

export interface PublicCollectionsService {
  list(query: PaginationQuery): Promise<Page<PublicCollectionListItem>>;
  /** One published collection with one page of its public games. */
  getBySlug(slug: string, query: PaginationQuery): Promise<PublicCollectionPage>;
}

export function createPublicCollectionsService({
  database,
  repository,
  publicUrls,
  publicGames,
  seo,
}: PublicCollectionsDependencies): PublicCollectionsService {
  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { rows, total } = await repository.findPublishedPage(database, window);
        return {
          items: rows.flatMap((row) => {
            const item = toPublicCollectionListItem(row, publicUrls);
            return item === null ? [] : [item];
          }),
          total,
        };
      });
    },

    async getBySlug(slug, { page, pageSize }) {
      const row = await repository.findPublishedBySlug(database, slug);
      const collection = row === null ? null : toPublicCollectionListItem(row, publicUrls);
      if (row === null || collection === null) {
        throw new NotFoundError('NOT_FOUND', 'This collection does not exist.');
      }
      const ids = await repository.findPublicGameIds(database, row.id, {
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      const subject = collectionSubject({ ...collection, descriptionHtml: row.descriptionHtml });
      return {
        data: {
          ...collection,
          descriptionHtml: row.descriptionHtml,
          games: await publicGames.summariesByIds(ids),
          seo: await seo.forItem({ entityType: 'COLLECTION', entityId: row.id }, subject),
        },
        meta: buildPaginationMeta(page, pageSize, row.publicGamesCount),
      };
    },
  };
}
