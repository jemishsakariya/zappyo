/**
 * The blog module (kyp/backend/api-design.md, blogs; P4-BE-08): posts with revisions, categories, tags and
 * authors for admins; the published posts and the categories for the public; the draft preview.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { createContentPreviewTokens } from '../../common/content/content-preview-tokens.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { SeoResolver } from '../seo/index.js';
import { registerBlogTaxonomyAdminRoutes } from './blog-taxonomy.admin-routes.js';
import { createBlogTaxonomyRepository } from './blog-taxonomy.repository.js';
import { createBlogTaxonomyService } from './blog-taxonomy.service.js';
import { registerBlogPostsAdminRoutes } from './blogs.admin-routes.js';
import { registerBlogsInternalRoutes } from './blogs.internal-routes.js';
import { createPublicBlogService, createPublicPostBuilder } from './blogs.public-service.js';
import { createBlogPostsRepository } from './blogs.repository.js';
import { registerPublicBlogRoutes } from './blogs.routes.js';
import { createBlogPostsService } from './blogs.service.js';
import { registerBlogPostPreviewRoutes } from './preview.routes.js';
import { createBlogPostPreviewService } from './preview.service.js';

export interface BlogsModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate' | 'combine'>;
  /** Gives the public post its `seo` block. */
  seo: Pick<SeoResolver, 'forItem'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  /** The current `ENCRYPTION_KEY` (hex), from which the preview tokens' secret is derived. */
  encryptionKeyHex: string;
  /** `API_INTERNAL_SECRET`: the worker's key to the scheduled-publication route. */
  internalSecret: string;
}

export function blogsModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    sanitizeHtml,
    cacheInvalidator,
    seo,
    publicUrls,
    encryptionKeyHex,
    internalSecret,
  }: BlogsModuleDependencies,
): void {
  const repository = createBlogPostsRepository(database);
  const previewTokens = createContentPreviewTokens({
    encryptionKeyHex,
    now: () => clock.now().getTime(),
  });
  const posts = createBlogPostsService({
    database,
    repository,
    sanitizeHtml,
    audit,
    clock,
    cacheInvalidator,
    previewTokens,
    publicUrls,
  });
  registerBlogPostsAdminRoutes(app, { service: posts });
  registerBlogsInternalRoutes(app, { service: posts, internalSecret });
  registerBlogTaxonomyAdminRoutes(app, {
    service: createBlogTaxonomyService({
      database,
      repository: createBlogTaxonomyRepository(database),
      audit,
      clock,
      cacheInvalidator,
      publicUrls,
    }),
  });
  registerPublicBlogRoutes(app, {
    service: createPublicBlogService({ database, repository, seo, publicUrls }),
  });
  registerBlogPostPreviewRoutes(app, {
    service: createBlogPostPreviewService({
      database,
      repository,
      previewTokens,
      buildPost: createPublicPostBuilder({ repository, seo, publicUrls }),
    }),
  });
}
