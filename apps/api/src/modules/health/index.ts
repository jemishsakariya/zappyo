import type { DatabaseClient } from '@zappyo/database';
import type { Storage } from '@zappyo/storage';

import type { RedisClient } from '../../common/cache/redis.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerHealthRoutes } from './health.routes.js';
import type { ReadinessCheck } from './readiness.js';

export interface HealthModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
  storage: Storage;
}

/** The health module: the ready check asks the database, Redis and every storage bucket. */
export function healthModule(
  app: ZappyoApp,
  { database, redis, storage }: HealthModuleDependencies,
): void {
  const checks: ReadinessCheck[] = [
    { name: 'database', check: () => database.$queryRaw`SELECT 1` },
    { name: 'redis', check: () => redis.ping() },
    { name: 'storage', check: () => storage.checkStorageHealth() },
  ];
  registerHealthRoutes(app, checks);
}
