/** The game builds module: version history, progress, overrides, retry and cancel (api-design.md). */
import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import { registerGameBuildsRoutes } from './game-builds.admin-routes.js';
import { createGameBuildsRepository } from './game-builds.repository.js';
import { createGameBuildsService } from './game-builds.service.js';

export interface GameBuildsModuleDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  logger: Logger;
}

export function gameBuildsModule(app: ZappyoApp, dependencies: GameBuildsModuleDependencies): void {
  registerGameBuildsRoutes(app, {
    service: createGameBuildsService({
      ...dependencies,
      repository: createGameBuildsRepository(dependencies.database),
    }),
  });
}
