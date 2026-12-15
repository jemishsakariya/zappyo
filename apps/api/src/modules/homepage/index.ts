/**
 * The homepage module: the ordered, configurable sections of the public homepage
 * (kyp/backend/api-design.md, homepage; decision BE-0017), for admins and, read-only, for the public.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { Cache } from '../../common/cache/cache.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicCategoriesService } from '../categories/categories.public-service.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import { registerHomepageAdminRoutes } from './homepage.admin-routes.js';
import { createPublicHomepageService } from './homepage.public-service.js';
import { createHomepageRepository } from './homepage.repository.js';
import { registerPublicHomepageRoutes } from './homepage.routes.js';
import { createHomepageService } from './homepage.service.js';

export interface HomepageModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  publicUrls: Pick<PublicUrls, 'media'>;
  publicGames: Pick<PublicGamesService, 'summariesById'>;
  publicCategories: Pick<PublicCategoriesService, 'listTreeWithIds'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  cache: Pick<Cache, 'getOrLoad'>;
}

export function homepageModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls,
    publicGames,
    publicCategories,
    cacheInvalidator,
    cache,
  }: HomepageModuleDependencies,
): void {
  const repository = createHomepageRepository();
  registerHomepageAdminRoutes(app, {
    service: createHomepageService({
      database,
      repository,
      publicUrls,
      sanitizeHtml,
      audit,
      clock,
      cacheInvalidator,
    }),
  });
  registerPublicHomepageRoutes(app, {
    service: createPublicHomepageService({
      database,
      repository,
      publicUrls,
      publicGames,
      publicCategories,
      cache,
    }),
  });
}
