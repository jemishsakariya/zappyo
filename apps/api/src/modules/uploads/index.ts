/** The uploads module: upload sessions straight to quarantine (kyp/backend/game-pipeline.md section 4). */
import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';
import type { UploadsSettings } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { registerUploadsRoutes } from './uploads.admin-routes.js';
import { createUploadsRepository } from './uploads.repository.js';
import { createUploadsService } from './uploads.service.js';

/** The part plan and session rules, shared with submission uploads (P6-BE-05). */
export { effectiveStatus, isCompletePartList, partPlanFor } from './uploads.rules.js';

export interface UploadsModuleDependencies {
  database: DatabaseClient;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  clock: Clock;
  readLimits: () => Promise<UploadsSettings>;
  logger: Logger;
}

export function uploadsModule(app: ZappyoApp, dependencies: UploadsModuleDependencies): void {
  registerUploadsRoutes(app, {
    service: createUploadsService({ ...dependencies, repository: createUploadsRepository() }),
  });
}
