/**
 * The collections module: hand-picked, ordered lists of games (kyp/backend/api-design.md, collections), for
 * admins and, read-only, for the public.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import type { SeoResolver } from '../seo/index.js';
import { registerCollectionsAdminRoutes } from './collections.admin-routes.js';
import { createPublicCollectionsService } from './collections.public-service.js';
import { createCollectionsRepository } from './collections.repository.js';
import { registerPublicCollectionsRoutes } from './collections.routes.js';
import { createCollectionsService } from './collections.service.js';

export interface CollectionsModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  publicUrls: Pick<PublicUrls, 'media'>;
  /** The games module's public reads, which turn a collection's ordered ids into tiles. */
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  /** Gives the public collection page its `seo` block. */
  seo: Pick<SeoResolver, 'forItem'>;
}

export function collectionsModule(
  app: ZappyoApp,
  {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls,
    publicGames,
    cacheInvalidator,
    seo,
  }: CollectionsModuleDependencies,
): void {
  const repository = createCollectionsRepository(database);
  registerCollectionsAdminRoutes(app, {
    service: createCollectionsService({
      database,
      repository,
      publicUrls,
      sanitizeHtml,
      audit,
      clock,
      cacheInvalidator,
    }),
  });
  registerPublicCollectionsRoutes(app, {
    service: createPublicCollectionsService({
      database,
      repository,
      publicUrls,
      publicGames,
      seo,
    }),
  });
}
