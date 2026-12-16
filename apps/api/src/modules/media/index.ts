/** The media module: the media library (kyp/backend/api-design.md, media). */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { registerMediaRoutes } from './media.admin-routes.js';
import { createMediaRepository } from './media.repository.js';
import { createMediaService } from './media.service.js';

export interface MediaModuleDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  jobs: JobProducer;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock: Clock;
  logger: Logger;
}

export function mediaModule(app: ZappyoApp, dependencies: MediaModuleDependencies): void {
  registerMediaRoutes(app, {
    service: createMediaService({
      ...dependencies,
      repository: createMediaRepository(dependencies.database),
    }),
  });
}
