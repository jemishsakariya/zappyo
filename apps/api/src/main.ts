/**
 * Starts the API. Nothing else: everything is built in app.ts.
 * On SIGTERM or SIGINT it stops accepting connections, lets running requests finish, then exits.
 */
import { createDatabaseClient } from '@zappyo/database';
import { createNodeMonitor } from '@zappyo/monitoring/node';

import { buildApp } from './app.js';
import { createRedisClient } from './common/cache/redis.js';
import { createLogger } from './common/logger/logger.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';

/** After this long, a shutdown that is still waiting gives up and exits anyway. */
const SHUTDOWN_TIMEOUT_MS = 10_000;
/** How long the shutdown waits for the last error reports to reach the error tracker. */
const MONITOR_FLUSH_TIMEOUT_MS = 2_000;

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
const redis = createRedisClient({ url: config.redis.url, logger });
// Without SENTRY_DSN this is the disabled monitor: nothing is sent (decision 0031 section 5).
const monitor = createNodeMonitor({ ...config.monitoring, service: 'api' });
const app = await buildApp({ config, logger, database, redis, monitor });

let isShuttingDown = false;
async function shutDown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const forceExit = setTimeout(() => {
    logger.error('shutdown took too long; exiting anyway');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  await app.close();
  await database.$disconnect();
  redis.disconnect();
  await monitor.close(MONITOR_FLUSH_TIMEOUT_MS);
  logger.info('stopped');
  process.exit(0);
}

process.once('SIGTERM', (signal) => void shutDown(signal));
process.once('SIGINT', (signal) => void shutDown(signal));

try {
  await app.listen({ host: config.server.host, port: config.server.port });
} catch (error) {
  logger.fatal({ err: error }, 'could not start the API');
  monitor.captureError(error, { tags: { phase: 'start' } });
  await monitor.flush(MONITOR_FLUSH_TIMEOUT_MS);
  process.exit(1);
}
