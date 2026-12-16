/** The developers module: the admin developer list, detail and edit (kyp/backend/api-design.md, developers). */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerDevelopersAdminRoutes } from './developers.admin-routes.js';
import { createDevelopersRepository } from './developers.repository.js';
import { createDevelopersService } from './developers.service.js';

export interface DevelopersModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
}

export function developersModule(
  app: ZappyoApp,
  { database, audit, clock }: DevelopersModuleDependencies,
): void {
  registerDevelopersAdminRoutes(app, {
    service: createDevelopersService({
      database,
      repository: createDevelopersRepository(database),
      audit,
      clock,
    }),
  });
}
