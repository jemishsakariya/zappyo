/**
 * Draft pages for the website's preview mode, `GET /v1/preview/pages/{pageId}?token=` (P4-BE-07). The token
 * must be a valid, unexpired content preview token for this exact page, issued to an admin who still may
 * manage pages. The answer is the page as it is now, whatever its status.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PreviewPage } from '@zappyo/validation';

import type { ContentPreviewTokens } from '../../common/content/content-preview-tokens.js';
import { adminMayStillPreview } from '../../common/content/preview-access.js';
import { ForbiddenError, NotFoundError } from '../../common/errors/index.js';
import { pageSubject, type SeoResolver } from '../seo/index.js';
import type { PagesRepository } from './pages.repository.js';

export interface PagePreviewServiceDependencies {
  database: DatabaseClient;
  repository: Pick<PagesRepository, 'findById'>;
  previewTokens: Pick<ContentPreviewTokens, 'read'>;
  seo: Pick<SeoResolver, 'forItem'>;
}

export interface PagePreviewService {
  get(pageId: string, token: string): Promise<PreviewPage>;
}

const REFUSED_MESSAGE = 'This preview link is not valid or has expired. Open the preview again.';

export function createPagePreviewService({
  database,
  repository,
  previewTokens,
  seo,
}: PagePreviewServiceDependencies): PagePreviewService {
  return {
    async get(pageId, token) {
      const grant = previewTokens.read(token);
      if (
        grant?.kind !== 'page' ||
        grant.itemId !== pageId ||
        !(await adminMayStillPreview(database, grant.adminUserId, 'pages.manage'))
      ) {
        throw new ForbiddenError('FORBIDDEN', REFUSED_MESSAGE);
      }
      const row = await repository.findById(database, pageId);
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', 'This page does not exist.');
      }
      return {
        slug: row.slug,
        title: row.title,
        contentHtml: row.contentHtml,
        templateKey: row.templateKey,
        isIndexable: row.isIndexable,
        status: row.status,
        publishedAt: row.publishedAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
        seo: await seo.forItem({ entityType: 'CONTENT_PAGE', entityId: row.id }, pageSubject(row)),
      };
    },
  };
}
