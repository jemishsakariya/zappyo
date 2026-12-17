/**
 * Builds what every job is given (`JobServices`) from the configuration, for `main.ts` (the worker) and
 * `run-job.ts` (one job by hand), and closes it again.
 */
import { createDatabaseClient } from '@zappyo/database';
import { DISABLED_MONITOR, type ErrorMonitor } from '@zappyo/monitoring';
import { createStorage } from '@zappyo/storage';
import { analyticsBufferKeyOf, queuePrefixOf } from '@zappyo/validation';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

import { createAnalyticsBuffer } from '../analytics/analytics-buffer.js';
import type { Config } from '../config/config.js';
import { createLogTransport, createSmtpTransport } from '../email/transport.js';
import { createOperationsProbes } from '../operations/operations-probes.js';
import { createClamavClient } from '../security-scanning/clamav-client.js';
import type { JobServices } from './define-job.js';
import { createEdgeCache } from './edge-cache.js';
import { createInternalApi } from './internal-api.js';
import { createWebsite } from './website.js';

/**
 * Upper bounds for the worker's own Redis connections (P8-BE-07): connecting, and any one command. Only
 * for connections that never block: BullMQ's queue connections wait on blocking commands by design and
 * keep ioredis's defaults.
 */
export const REDIS_COMMAND_TIMEOUTS = { connectTimeout: 5_000, commandTimeout: 5_000 } as const;

export interface OpenServices {
  services: JobServices & Required<Pick<JobServices, 'analyticsBuffer' | 'monitor' | 'operations'>>;
  /** Disconnects the database, storage and Redis. */
  close(): Promise<void>;
}

/** `monitor`: the process's error tracker (`createNodeMonitor`); the disabled one when left out. */
export function openJobServices(
  config: Config,
  logger: Logger,
  monitor: ErrorMonitor = DISABLED_MONITOR,
): OpenServices {
  const database = createDatabaseClient({
    url: config.database.url,
    poolMax: config.database.poolMax,
  });
  const storage = createStorage(config.storage);
  // The list the API fills with analytics events (P7-BE-04); its own connection.
  const analyticsRedis = new Redis(config.redis.url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    ...REDIS_COMMAND_TIMEOUTS,
  });
  const clamav = createClamavClient(config.clamav);
  const operationsProbes = createOperationsProbes({
    redisUrl: config.redis.url,
    prefix: queuePrefixOf(config.environment),
    database,
    clamav,
    logger,
  });
  return {
    services: {
      logger,
      database,
      email:
        config.email.smtp === null
          ? createLogTransport(logger)
          : createSmtpTransport(config.email.smtp, config.email.from),
      storage,
      clamav,
      tempDir: config.tempDir,
      internalApi: createInternalApi({
        baseUrl: config.internalApi.url,
        secret: config.internalApi.secret,
      }),
      website:
        config.website === null
          ? null
          : createWebsite({ baseUrl: config.website.url, secret: config.website.revalidateSecret }),
      analyticsBuffer: createAnalyticsBuffer({
        redis: analyticsRedis,
        key: analyticsBufferKeyOf(config.environment),
      }),
      monitor,
      operations: { config: config.operations, probes: operationsProbes },
      ...(config.edgeCache === null ? {} : { edgeCache: createEdgeCache(config.edgeCache) }),
      now: () => new Date(),
    },
    async close() {
      await operationsProbes.close();
      analyticsRedis.disconnect();
      storage.close();
      await database.$disconnect();
    },
  };
}
