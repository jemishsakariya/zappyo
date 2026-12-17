/**
 * Starts the worker: one BullMQ worker per queue and the repeatable schedules. On SIGTERM or SIGINT it
 * stops taking jobs, lets running ones finish (up to WORKER_SHUTDOWN_TIMEOUT_MS) and exits
 * (kyp/backend/jobs-and-worker.md section 7).
 */
import { createDatabaseClient } from '@zappyo/database';
import { createStorage } from '@zappyo/storage';
import { analyticsBufferKeyOf, queuePrefixOf } from '@zappyo/validation';
import { Redis } from 'ioredis';

import { createAnalyticsBuffer } from './analytics/analytics-buffer.js';
import { createLogger } from './common/logger/logger.js';
import { createWorkerRuntime } from './common/runtime.js';
import { createInternalApi } from './common/internal-api.js';
import { createWebsite } from './common/website.js';
import { registerSchedules } from './common/scheduler.js';
import { createStatusServer } from './common/status-server.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';
import { createLogTransport, createSmtpTransport } from './email/transport.js';
import { createClamavClient } from './security-scanning/clamav-client.js';
import { JOBS, SCHEDULES } from './jobs.js';

function readConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfigOrExit();
const logger = createLogger({ level: config.log.level });
const database = createDatabaseClient({
  url: config.database.url,
  poolMax: config.database.poolMax,
});
const storage = createStorage(config.storage);
const clamav = createClamavClient(config.clamav);
const prefix = queuePrefixOf(config.environment);
// The list the API fills with analytics events (P7-BE-04); its own connection, like the status check's.
const analyticsRedis = new Redis(config.redis.url, { lazyConnect: true, maxRetriesPerRequest: 1 });
const runtime = createWorkerRuntime({
  redisUrl: config.redis.url,
  prefix,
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
    now: () => new Date(),
  },
  jobs: JOBS,
  concurrency: config.concurrency,
  shutdownTimeoutMs: config.shutdownTimeoutMs,
});

// Its own connection, so a busy queue connection never delays the health answer.
const statusRedis = new Redis(config.redis.url, { lazyConnect: true, maxRetriesPerRequest: 1 });
const statusServer = createStatusServer([
  { name: 'database', check: () => database.$queryRaw`SELECT 1` },
  { name: 'redis', check: () => statusRedis.ping() },
  { name: 'storage', check: () => storage.checkStorageHealth() },
  // Builds are never processed without a malware scan, so a worker without ClamAV is not ready.
  { name: 'clamav', check: () => clamav.ping() },
]);

let isShuttingDown = false;
async function shutDown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  logger.info({ signal }, 'shutting down');
  await statusServer.close();
  await runtime.close();
  statusRedis.disconnect();
  analyticsRedis.disconnect();
  storage.close();
  await database.$disconnect();
  process.exit(0);
}

process.once('SIGTERM', (signal) => void shutDown(signal));
process.once('SIGINT', (signal) => void shutDown(signal));

try {
  await registerSchedules({ redisUrl: config.redis.url, prefix, schedules: SCHEDULES, logger });
  await runtime.start();
  await statusServer.listen(config.status.port, config.status.host);
  logger.info({ port: config.status.port }, 'status server listening');
} catch (error) {
  logger.fatal({ err: error }, 'could not start the worker');
  process.exit(1);
}
