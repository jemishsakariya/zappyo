/**
 * The game builds module: version history, progress, overrides, retry, cancel, delete and private preview
 * (api-design.md), the proxy's game-origin and preview checks (`/internal/*`, BE-0007), and the build
 * housekeeping the worker starts (`/internal/*`, BE-0010).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';
import type { RuntimeConfig } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { registerGameBuildsRoutes } from './game-builds.admin-routes.js';
import { registerGameBuildsInternalRoutes } from './game-builds.internal-routes.js';
import { createGameBuildsRepository } from './game-builds.repository.js';
import { createGameBuildsService, type BuildRetention } from './game-builds.service.js';
import { registerOriginCheckRoutes } from './origin-check.internal-routes.js';
import { createOriginCheckRepository } from './origin-check.repository.js';
import { createOriginCheckService } from './origin-check.service.js';
import { createPreviewTokens, type PreviewTokens } from './preview-token.js';

export { gameOriginCacheName } from './origin-check.service.js';
export { PREVIEW_TOKEN_LIFETIME_SECONDS, type PreviewTokens } from './preview-token.js';

/** What other modules may use: the preview tokens, for a submission's preview (P6-BE-09). */
export interface GameBuildsModule {
  previewTokens: PreviewTokens;
}

export interface GameBuildsModuleDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  cache: Cache;
  cacheInvalidator: CacheInvalidator;
  logger: Logger;
  clock: Clock;
  /** The current `ENCRYPTION_KEY`; the preview token key is derived from it. */
  encryptionKeyHex: string;
  /** `API_INTERNAL_SECRET`, sent by the proxy with every check and by the worker. */
  internalSecret: string;
  /** The build retention settings (settings group `games`). */
  readRetention: () => Promise<BuildRetention>;
  /** The runtime configuration of a game without its own: the player defaults (settings group `games`). */
  readRuntimeDefaults: () => Promise<RuntimeConfig>;
  gameDomain: string;
  sites: { webOrigin: string; adminOrigin: string };
}

export function gameBuildsModule(
  app: ZappyoApp,
  dependencies: GameBuildsModuleDependencies,
): GameBuildsModule {
  const { database, storage, cache, logger, clock } = dependencies;
  const previewTokens = createPreviewTokens({
    encryptionKeyHex: dependencies.encryptionKeyHex,
    now: () => clock.now().getTime(),
  });

  const service = createGameBuildsService({
    database,
    storage,
    jobs: dependencies.jobs,
    audit: dependencies.audit,
    logger,
    repository: createGameBuildsRepository(database),
    publicUrls: storage.publicUrls,
    previewTokens,
    cache,
    cacheInvalidator: dependencies.cacheInvalidator,
    clock,
    readRetention: dependencies.readRetention,
  });
  registerGameBuildsRoutes(app, { service });
  registerGameBuildsInternalRoutes(app, { service, internalSecret: dependencies.internalSecret });

  registerOriginCheckRoutes(app, {
    internalSecret: dependencies.internalSecret,
    service: createOriginCheckService({
      repository: createOriginCheckRepository(database),
      previewTokens,
      cache,
      logger,
      gameDomain: dependencies.gameDomain,
      sites: dependencies.sites,
      readRuntimeDefaults: dependencies.readRuntimeDefaults,
    }),
  });
  return { previewTokens };
}
