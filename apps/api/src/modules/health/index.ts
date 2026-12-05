import type { DatabaseClient } from '@zappyo/database';

import type { RedisClient } from '../../common/cache/redis.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerHealthRoutes } from './health.routes.js';
import type { ReadinessCheck } from './readiness.js';

export interface HealthModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
}

/** The health module. Storage joins the ready check when its client exists (P1-BE-22). */
export function healthModule(app: ZappyoApp, { database, redis }: HealthModuleDependencies): void {
  const checks: ReadinessCheck[] = [
    { name: 'database', check: () => database.$queryRaw`SELECT 1` },
    { name: 'redis', check: () => redis.ping() },
  ];
  registerHealthRoutes(app, checks);
}
