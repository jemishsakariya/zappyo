/**
 * Starts the API. Nothing else: everything is built in app.ts.
 * On SIGTERM or SIGINT it stops accepting connections, lets running requests finish, then exits.
 */
import { createDatabaseClient } from '@zappyo/database';

import { buildApp } from './app.js';
import { createRedisClient } from './common/cache/redis.js';
import { createLogger } from './common/logger/logger.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';

/** After this long, a shutdown that is still waiting gives up and exits anyway. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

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
const app = await buildApp({ config, logger, database, redis });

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
  logger.info('stopped');
  process.exit(0);
}

process.once('SIGTERM', (signal) => void shutDown(signal));
process.once('SIGINT', (signal) => void shutDown(signal));

try {
  await app.listen({ host: config.server.host, port: config.server.port });
} catch (error) {
  logger.fatal({ err: error }, 'could not start the API');
  process.exit(1);
}
