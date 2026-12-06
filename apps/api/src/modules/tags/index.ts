/** The tags module: the tags of the catalogue (kyp/backend/api-design.md, tags). */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerTagsRoutes } from './tags.admin-routes.js';
import { createTagsRepository } from './tags.repository.js';
import { createTagsService } from './tags.service.js';

export interface TagsModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
}

export function tagsModule(
  app: ZappyoApp,
  { database, audit, clock }: TagsModuleDependencies,
): void {
  registerTagsRoutes(app, {
    service: createTagsService({
      database,
      repository: createTagsRepository(database),
      audit,
      clock,
    }),
  });
}
