/** The categories module: the category tree of the catalogue (kyp/backend/api-design.md, categories). */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerCategoriesRoutes } from './categories.admin-routes.js';
import { createCategoriesRepository } from './categories.repository.js';
import { createCategoriesService } from './categories.service.js';

export interface CategoriesModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  publicUrls: Pick<PublicUrls, 'media'>;
}

export function categoriesModule(
  app: ZappyoApp,
  { database, audit, clock, sanitizeHtml, publicUrls }: CategoriesModuleDependencies,
): void {
  registerCategoriesRoutes(app, {
    service: createCategoriesService({
      database,
      repository: createCategoriesRepository(),
      audit,
      clock,
      sanitizeHtml,
      publicUrls,
    }),
  });
}
