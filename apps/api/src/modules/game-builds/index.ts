/**
 * The game builds module: version history, progress, overrides, retry, cancel and private preview
 * (api-design.md), and the proxy's game-origin and preview checks (`/internal/*`, BE-0007).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { registerGameBuildsRoutes } from './game-builds.admin-routes.js';
import { createGameBuildsRepository } from './game-builds.repository.js';
import { createGameBuildsService } from './game-builds.service.js';
import { registerOriginCheckRoutes } from './origin-check.internal-routes.js';
import { createOriginCheckRepository } from './origin-check.repository.js';
import { createOriginCheckService } from './origin-check.service.js';
import { createPreviewTokens } from './preview-token.js';

export { gameOriginCacheName } from './origin-check.service.js';

export interface GameBuildsModuleDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  cache: Cache;
  logger: Logger;
  clock: Clock;
  /** The current `ENCRYPTION_KEY`; the preview token key is derived from it. */
  encryptionKeyHex: string;
  /** `API_INTERNAL_SECRET`, sent by the proxy with every check. */
  internalSecret: string;
  gameDomain: string;
  sites: { webOrigin: string; adminOrigin: string };
}

export function gameBuildsModule(app: ZappyoApp, dependencies: GameBuildsModuleDependencies): void {
  const { database, storage, cache, logger, clock } = dependencies;
  const previewTokens = createPreviewTokens({
    encryptionKeyHex: dependencies.encryptionKeyHex,
    now: () => clock.now().getTime(),
  });

  registerGameBuildsRoutes(app, {
    service: createGameBuildsService({
      database,
      storage,
      jobs: dependencies.jobs,
      audit: dependencies.audit,
      logger,
      repository: createGameBuildsRepository(database),
      publicUrls: storage.publicUrls,
      previewTokens,
      cache,
      clock,
    }),
  });

  registerOriginCheckRoutes(app, {
    internalSecret: dependencies.internalSecret,
    service: createOriginCheckService({
      repository: createOriginCheckRepository(database),
      previewTokens,
      cache,
      logger,
      gameDomain: dependencies.gameDomain,
      sites: dependencies.sites,
    }),
  });
}
