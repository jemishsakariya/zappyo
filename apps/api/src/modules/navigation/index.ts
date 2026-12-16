/**
 * The navigation module (P4-BE-11): the header, sidebar, footer and social menus, edited by admins and read
 * by the website in one answer.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicCategoriesService } from '../categories/categories.public-service.js';
import { registerNavigationAdminRoutes } from './navigation.admin-routes.js';
import { createLinkResolver } from './navigation.links.js';
import { createNavigationRepository } from './navigation.repository.js';
import { registerPublicNavigationRoutes } from './navigation.routes.js';
import { createNavigationService } from './navigation.service.js';

export interface NavigationModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  cache: Pick<Cache, 'getOrLoad'>;
  /** Which categories the public sees, for category links. */
  publicCategories: Pick<PublicCategoriesService, 'listTreeWithIds'>;
}

export function navigationModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    cacheInvalidator,
    cache,
    publicCategories,
  }: NavigationModuleDependencies,
): void {
  const repository = createNavigationRepository();
  const service = createNavigationService({
    database,
    repository,
    links: createLinkResolver({ repository, publicCategories }),
    audit,
    clock,
    cacheInvalidator,
    cache,
  });
  registerNavigationAdminRoutes(app, { service });
  registerPublicNavigationRoutes(app, { service });
}
