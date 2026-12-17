/**
 * The analytics module (kyp/backend/analytics.md): the admin dashboard numbers (P2-BE-25), event collection
 * (`POST /v1/analytics/events`, P7-BE-02 and P7-BE-03), the events the API records on its own routes, the
 * reports (P7-BE-07) and the internal route the worker calls after new rankings (P7-BE-06).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { Logger } from 'pino';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import { registerDashboardRoutes } from './dashboard.admin-routes.js';
import { createDashboardRepository } from './dashboard.repository.js';
import { createDashboardService } from './dashboard.service.js';
import { createEventBuffer } from './event-buffer.js';
import { registerAnalyticsEventRoutes } from './events.routes.js';
import { createAnalyticsEventsService, type AnalyticsEventsService } from './events.service.js';
import { registerRankingsInternalRoutes } from './rankings.internal-routes.js';
import { registerAnalyticsReportRoutes } from './reports.admin-routes.js';
import { createAnalyticsReportsRepository } from './reports.repository.js';
import { createAnalyticsReportsService } from './reports.service.js';
import { createVisitorHasher } from './visitor-hash.js';

export type { ApiEvent } from './events.service.js';

/** Records an event of the API's own (`rating_set`, `game_report_submitted`); never throws. */
export type ApiEventRecorder = AnalyticsEventsService['recordApiEvent'];

export interface AnalyticsModuleDependencies {
  database: DatabaseClient;
  redis: RedisClient;
  redisKeys: RedisKeys;
  rateLimiter: RateLimiter;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock: Clock;
  logger: Logger;
  /** `analytics.isCollecting`, from the cached public settings. */
  readCollecting: () => Promise<boolean>;
  /** `ANALYTICS_TEST_TRAFFIC=allow` (test servers only). */
  countsAutomatedBrowsers: boolean;
  webOrigin: string;
  internalSecret: string;
}

/** What other modules use: the recorder of the API's own events. */
export interface AnalyticsModule {
  recordEvent: ApiEventRecorder;
}

export function analyticsModule(
  app: ZappyoApp,
  dependencies: AnalyticsModuleDependencies,
): AnalyticsModule {
  const { database, redis, redisKeys, logger } = dependencies;
  registerDashboardRoutes(app, {
    service: createDashboardService({ repository: createDashboardRepository(database) }),
  });
  const events = createAnalyticsEventsService({
    ...dependencies,
    visitorHasher: createVisitorHasher({ redis, keys: redisKeys }),
    buffer: createEventBuffer({ redis, keys: redisKeys, logger }),
  });
  registerAnalyticsEventRoutes(app, { service: events });
  registerAnalyticsReportRoutes(app, {
    service: createAnalyticsReportsService({
      repository: createAnalyticsReportsRepository(database),
    }),
  });
  registerRankingsInternalRoutes(app, dependencies);
  return { recordEvent: (event, context) => events.recordApiEvent(event, context) };
}
