/** The tags module: the tags of the catalogue (kyp/backend/api-design.md, tags), for admins and the public. */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { SeoResolver } from '../seo/index.js';
import { registerTagsRoutes } from './tags.admin-routes.js';
import { createPublicTagsRepository } from './tags.public-repository.js';
import { createPublicTagsService } from './tags.public-service.js';
import { createTagsRepository } from './tags.repository.js';
import { registerPublicTagsRoutes } from './tags.routes.js';
import { createTagsService } from './tags.service.js';

export interface TagsModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  /** Gives the public tag page its `seo` block. */
  seo: Pick<SeoResolver, 'forItem' | 'settings'>;
}

export function tagsModule(
  app: ZappyoApp,
  { database, audit, clock, cacheInvalidator, seo }: TagsModuleDependencies,
): void {
  registerTagsRoutes(app, {
    service: createTagsService({
      database,
      repository: createTagsRepository(database),
      audit,
      clock,
      cacheInvalidator,
    }),
  });
  registerPublicTagsRoutes(app, {
    service: createPublicTagsService({ database, repository: createPublicTagsRepository(), seo }),
  });
}
