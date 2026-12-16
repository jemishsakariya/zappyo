/**
 * The CMS pages module (kyp/backend/api-design.md, pages; P4-BE-06): pages at `/{slug}` with revisions, for
 * admins, and the published ones for the public.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { createContentPreviewTokens } from '../../common/content/content-preview-tokens.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { SeoResolver } from '../seo/index.js';
import { registerPagesAdminRoutes } from './pages.admin-routes.js';
import { registerPagesInternalRoutes } from './pages.internal-routes.js';
import { createPublicPagesService } from './pages.public-service.js';
import { createPagesRepository } from './pages.repository.js';
import { registerPublicPagesRoutes } from './pages.routes.js';
import { createPagesService } from './pages.service.js';
import { registerPagePreviewRoutes } from './preview.routes.js';
import { createPagePreviewService } from './preview.service.js';

export interface PagesModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate' | 'combine'>;
  /** Gives the public page its `seo` block. */
  seo: Pick<SeoResolver, 'forItem'>;
  /** The current `ENCRYPTION_KEY` (hex), from which the preview tokens' secret is derived. */
  encryptionKeyHex: string;
  /** `API_INTERNAL_SECRET`: the worker's key to the scheduled-publication route. */
  internalSecret: string;
}

export function pagesModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    sanitizeHtml,
    cacheInvalidator,
    seo,
    encryptionKeyHex,
    internalSecret,
  }: PagesModuleDependencies,
): void {
  const repository = createPagesRepository(database);
  const previewTokens = createContentPreviewTokens({
    encryptionKeyHex,
    now: () => clock.now().getTime(),
  });
  const service = createPagesService({
    database,
    repository,
    sanitizeHtml,
    audit,
    clock,
    cacheInvalidator,
    previewTokens,
  });
  registerPagesAdminRoutes(app, { service });
  registerPagesInternalRoutes(app, { service, internalSecret });
  registerPublicPagesRoutes(app, {
    service: createPublicPagesService({ database, repository, seo }),
  });
  registerPagePreviewRoutes(app, {
    service: createPagePreviewService({ database, repository, previewTokens, seo }),
  });
}
