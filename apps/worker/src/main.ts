/**
 * Starts the worker: one BullMQ worker per queue and the repeatable schedules. On SIGTERM or SIGINT it
 * stops taking jobs, lets running ones finish (up to WORKER_SHUTDOWN_TIMEOUT_MS) and exits
 * (kyp/backend/jobs-and-worker.md section 7).
 */
import { queuePrefixOf } from '@zappyo/validation';
import { Redis } from 'ioredis';

import { createLogger } from './common/logger/logger.js';
import { createWorkerRuntime } from './common/runtime.js';
import { registerSchedules } from './common/scheduler.js';
import { openJobServices, REDIS_COMMAND_TIMEOUTS } from './common/services.js';
import { createStatusServer } from './common/status-server.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';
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
const open = openJobServices(config, logger);
const { database, storage, clamav } = open.services;
const prefix = queuePrefixOf(config.environment);
const runtime = createWorkerRuntime({
  redisUrl: config.redis.url,
  prefix,
  services: open.services,
  jobs: JOBS,
  concurrency: config.concurrency,
  shutdownTimeoutMs: config.shutdownTimeoutMs,
});

// Its own connection, so a busy queue connection never delays the health answer.
const statusRedis = new Redis(config.redis.url, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  ...REDIS_COMMAND_TIMEOUTS,
});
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
  await open.close();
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
