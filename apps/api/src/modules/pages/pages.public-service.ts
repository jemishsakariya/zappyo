/** The public CMS page, `GET /v1/pages/{slug}` (P4-BE-06): only a published page, with its `seo` block. */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicPage } from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { pageSubject, type SeoResolver } from '../seo/index.js';
import type { PagesRepository } from './pages.repository.js';

export interface PublicPagesServiceDependencies {
  database: DatabaseClient;
  repository: Pick<PagesRepository, 'findPublishedBySlug'>;
  seo: Pick<SeoResolver, 'forItem'>;
}

export interface PublicPagesService {
  getBySlug(slug: string): Promise<PublicPage>;
}

export function createPublicPagesService({
  database,
  repository,
  seo,
}: PublicPagesServiceDependencies): PublicPagesService {
  return {
    async getBySlug(slug) {
      const row = await repository.findPublishedBySlug(database, slug);
      // `findPublishedBySlug` only answers pages with a publication time.
      if (row === null || row.publishedAt === null) {
        throw new NotFoundError('NOT_FOUND', 'This page does not exist.');
      }
      return {
        slug: row.slug,
        title: row.title,
        contentHtml: row.contentHtml,
        templateKey: row.templateKey,
        isIndexable: row.isIndexable,
        publishedAt: row.publishedAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        seo: await seo.forItem({ entityType: 'CONTENT_PAGE', entityId: row.id }, pageSubject(row)),
      };
    },
  };
}
