/**
 * The player-auth module: player accounts and sessions (kyp/backend/auth-and-permissions.md section 11,
 * decision BE-0020), and the player's own account settings and deletion (decision BE-0024). `sessions` is
 * also the authenticator the player guard uses, so the module is created before the guard and its routes
 * are registered later.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Logger } from 'pino';

import type { SessionCookie } from '../../common/auth/session-cookie.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import type { EmailOutbox } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import { createAccountRepository } from './account.repository.js';
import { registerAccountRoutes } from './account.routes.js';
import { createAccountService } from './account.service.js';
import { createPlayerAuthRepository } from './player-auth.repository.js';
import { registerPlayerAuthRoutes } from './player-auth.routes.js';
import { createPlayerAuthService } from './player-auth.service.js';
import { createPlayerSessionsRepository } from './player-sessions.repository.js';
import {
  createPlayerSessionService,
  type PlayerSessionService,
} from './player-sessions.service.js';

export interface PlayerAuthModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
  redisKeys: RedisKeys;
  logger: Logger;
  clock: Clock;
  cookie: SessionCookie;
  emailOutbox: EmailOutbox;
  rateLimiter: RateLimiter;
  /** The website origin: emailed links point there. */
  webOrigin: string;
  /** The `registration.isOpen` setting. */
  readRegistrationOpen: () => Promise<boolean>;
}

export interface PlayerAuthModule {
  sessions: PlayerSessionService;
  registerRoutes(app: ZappyoApp): void;
}

export function createPlayerAuthModule({
  database,
  redis,
  redisKeys,
  logger,
  clock,
  cookie,
  emailOutbox,
  rateLimiter,
  webOrigin,
  readRegistrationOpen,
}: PlayerAuthModuleDependencies): PlayerAuthModule {
  const sessions = createPlayerSessionService({
    repository: createPlayerSessionsRepository(database),
    redis,
    keys: redisKeys,
    logger,
    clock,
  });
  const players = createPlayerAuthRepository(database);
  const service = createPlayerAuthService({
    database,
    repository: players,
    sessions,
    emailOutbox,
    rateLimiter,
    logger,
    clock,
    webOrigin,
    readRegistrationOpen,
  });
  return {
    sessions,
    registerRoutes: (app) => {
      registerPlayerAuthRoutes(app, { service, cookie, clock });
      registerAccountRoutes(app, {
        account: createAccountService({
          repository: createAccountRepository(database),
          players,
          sessions,
        }),
        cookie,
      });
    },
  };
}

export type { PlayerSessionService } from './player-sessions.service.js';
export { PLAYER_RESET_LINK_LIFETIME_MS, VERIFY_LINK_LIFETIME_MS } from './player-auth.service.js';
