/**
 * The admin-auth module: admin sessions and signing in (kyp/backend/auth-and-permissions.md).
 * `sessions` is also the authenticator the admin route guard uses.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Logger } from 'pino';

import type { SessionCookie } from '../../common/auth/session-cookie.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerAdminAuthRoutes } from './admin-auth.admin-routes.js';
import { createAdminAuthRepository } from './admin-auth.repository.js';
import { createAdminAuthService } from './admin-auth.service.js';
import { createAdminSessionsRepository } from './admin-sessions.repository.js';
import { createAdminSessionService, type AdminSessionService } from './admin-sessions.service.js';

export interface AdminAuthModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
  redisKeys: RedisKeys;
  logger: Logger;
  clock: Clock;
  cookie: SessionCookie;
}

export interface AdminAuthModule {
  sessions: AdminSessionService;
  registerRoutes(app: ZappyoApp): void;
}

export function createAdminAuthModule({
  database,
  redis,
  redisKeys,
  logger,
  clock,
  cookie,
}: AdminAuthModuleDependencies): AdminAuthModule {
  const sessionsRepository = createAdminSessionsRepository(database);
  const sessions = createAdminSessionService({
    repository: sessionsRepository,
    redis,
    keys: redisKeys,
    logger,
    clock,
  });
  const service = createAdminAuthService({
    repository: createAdminAuthRepository(database),
    sessionsRepository,
    sessions,
    clock,
  });
  return {
    sessions,
    registerRoutes: (app) => {
      registerAdminAuthRoutes(app, { service, cookie, clock });
    },
  };
}

export type { AdminSessionService } from './admin-sessions.service.js';
