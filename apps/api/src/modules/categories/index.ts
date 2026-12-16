/**
 * The categories module: the category tree of the catalogue (kyp/backend/api-design.md, categories), for
 * admins and, read-only, for the public.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { Cache } from '../../common/cache/cache.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicFaqs } from '../faqs/index.js';
import type { SeoResolver } from '../seo/index.js';
import { registerCategoriesRoutes } from './categories.admin-routes.js';
import { createPublicCategoriesRepository } from './categories.public-repository.js';
import {
  createPublicCategoriesService,
  type PublicCategoriesService,
} from './categories.public-service.js';
import { createCategoriesRepository } from './categories.repository.js';
import { registerPublicCategoriesRoutes } from './categories.routes.js';
import { createCategoriesService } from './categories.service.js';

export interface CategoriesModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  publicUrls: Pick<PublicUrls, 'media'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  cache: Pick<Cache, 'getOrLoad'>;
  /** Gives the public category page its `seo` block. */
  seo: Pick<SeoResolver, 'forItem' | 'settings'>;
  /** Gives the public category page its FAQ groups. */
  faqs: Pick<PublicFaqs, 'forCategory'>;
}

export interface CategoriesModule {
  /** The public category reads, for modules that show categories (the homepage). */
  publicCategories: PublicCategoriesService;
}

export function categoriesModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls,
    cacheInvalidator,
    cache,
    seo,
    faqs,
  }: CategoriesModuleDependencies,
): CategoriesModule {
  registerCategoriesRoutes(app, {
    service: createCategoriesService({
      database,
      repository: createCategoriesRepository(),
      audit,
      clock,
      sanitizeHtml,
      publicUrls,
      cacheInvalidator,
    }),
  });
  const publicCategories = createPublicCategoriesService({
    database,
    publicUrls,
    repository: createPublicCategoriesRepository(),
    cache,
    seo,
    faqs,
  });
  registerPublicCategoriesRoutes(app, { service: publicCategories });
  return { publicCategories };
}
