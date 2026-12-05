import type { DatabaseClient } from '@zappyo/database';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerHealthRoutes } from './health.routes.js';
import type { ReadinessCheck } from './readiness.js';

export interface HealthModuleDependencies {
  database: DatabaseClient;
}

/** The health module. Redis and storage join the ready check when their clients exist. */
export function healthModule(app: ZappyoApp, { database }: HealthModuleDependencies): void {
  const checks: ReadinessCheck[] = [
    { name: 'database', check: () => database.$queryRaw`SELECT 1` },
  ];
  registerHealthRoutes(app, checks);
}
