/**
 * The system module: the admin's read-only operational views of queues, jobs, failed builds and storage
 * usage (kyp/backend/api-design.md, system; P7-BE-08).
 */
import type { DatabaseClient } from '@zappyo/database';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { QueueInspector } from '../../common/queues/queue-inspector.js';
import type { Clock } from '../../common/time/clock.js';
import { registerSystemAdminRoutes } from './system.admin-routes.js';
import { createSystemRepository } from './system.repository.js';
import { createSystemService, type SystemService } from './system.service.js';

export interface SystemModuleDependencies {
  database: DatabaseClient;
  queues: Pick<QueueInspector, 'counts' | 'listJobs'>;
  clock: Clock;
}

/** What other modules use: the dashboard's storage summary. */
export interface SystemModule {
  storageSummary: SystemService['storageSummary'];
}

export function systemModule(
  app: ZappyoApp,
  { database, queues, clock }: SystemModuleDependencies,
): SystemModule {
  const service = createSystemService({
    repository: createSystemRepository(database),
    queues,
    clock,
  });
  registerSystemAdminRoutes(app, { service });
  return { storageSummary: () => service.storageSummary() };
}
