/**
 * The admin-auth module: admin sessions, signing in, two-factor and passwords
 * (kyp/backend/auth-and-permissions.md).
 * `sessions` is also the authenticator the admin route guard uses.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Logger } from 'pino';

import type { SessionCookie } from '../../common/auth/session-cookie.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import type { AuditLog } from '../../common/audit/index.js';
import type { IpHasher, SecretBox } from '../../common/crypto/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import { registerAdminAuthRoutes } from './admin-auth.admin-routes.js';
import { createAdminAuthRepository } from './admin-auth.repository.js';
import { createAdminAuthService } from './admin-auth.service.js';
import { createAdminSessionsRepository } from './admin-sessions.repository.js';
import { createAdminSessionService, type AdminSessionService } from './admin-sessions.service.js';
import { createLockout, type LockoutPolicy } from './lockout.js';
import { registerPasswordRoutes } from './password.admin-routes.js';
import { createPasswordRepository } from './password.repository.js';
import { createPasswordService } from './password.service.js';
import { registerTotpRoutes } from './totp.admin-routes.js';
import { createTotpService } from './totp.service.js';

export interface AdminAuthModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
  redisKeys: RedisKeys;
  logger: Logger;
  clock: Clock;
  cookie: SessionCookie;
  secretBox: SecretBox;
  lockoutPolicy: LockoutPolicy;
  audit: AuditLog;
  hashIp: IpHasher;
  emailOutbox: EmailOutbox;
  rateLimiter: RateLimiter;
  /** The admin panel origin: reset links point there. */
  adminOrigin: string;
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
  secretBox,
  lockoutPolicy,
  audit,
  hashIp,
  emailOutbox,
  rateLimiter,
  adminOrigin,
}: AdminAuthModuleDependencies): AdminAuthModule {
  const sessionsRepository = createAdminSessionsRepository(database);
  const sessions = createAdminSessionService({
    repository: sessionsRepository,
    redis,
    keys: redisKeys,
    logger,
    clock,
    hashIp,
  });
  const repository = createAdminAuthRepository(database);
  const lockout = createLockout({ repository, policy: lockoutPolicy, clock, logger, audit });
  const totp = createTotpService({ repository, sessions, secretBox, lockout, audit, clock });
  const service = createAdminAuthService({
    database,
    repository,
    sessionsRepository,
    sessions,
    lockout,
    audit,
    clock,
  });
  const password = createPasswordService({
    database,
    repository: createPasswordRepository(database),
    sessions,
    lockout,
    audit,
    emailOutbox,
    rateLimiter,
    logger,
    clock,
    adminOrigin,
  });
  return {
    sessions,
    registerRoutes: (app) => {
      registerAdminAuthRoutes(app, { service, cookie, clock });
      registerTotpRoutes(app, { service: totp, cookie, clock });
      registerPasswordRoutes(app, { service: password, cookie, clock });
    },
  };
}

export type { AdminSessionService } from './admin-sessions.service.js';
export { DEFAULT_LOCKOUT_POLICY, type LockoutPolicy } from './lockout.js';
export { RESET_LINK_LIFETIME_MS } from './password.service.js';
