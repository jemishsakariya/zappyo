/** The games module: admin game management and publication (kyp/backend/api-design.md, games). */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { registerGamesRoutes } from './games.admin-routes.js';
import { registerGamesInternalRoutes } from './games.internal-routes.js';
import { createGamesRepository } from './games.repository.js';
import { createGamesService } from './games.service.js';

export interface GamesModuleDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cache: Cache;
  jobs: JobProducer;
  logger: Logger;
  /** `API_INTERNAL_SECRET`, sent by the worker to start the scheduled publish. */
  internalSecret: string;
}

export function gamesModule(app: ZappyoApp, dependencies: GamesModuleDependencies): void {
  const { internalSecret, ...serviceDependencies } = dependencies;
  const service = createGamesService({
    ...serviceDependencies,
    repository: createGamesRepository(),
  });
  registerGamesRoutes(app, { service });
  registerGamesInternalRoutes(app, { service, internalSecret });
}
