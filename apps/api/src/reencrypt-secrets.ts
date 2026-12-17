/**
 * Re-encrypts every stored secret with the current `ENCRYPTION_KEY`, then exits (P8-BE-04, kyp/runbooks.md
 * "Rotate a secret"):
 *
 *   pnpm --filter @zappyo/api reencrypt-secrets      (from source, reading the root .env)
 *   node dist/reencrypt-secrets.js                    (the API image, with the production environment)
 *
 * Run it while the API has the new key as `ENCRYPTION_KEY` and the old one in `ENCRYPTION_KEYS_PREVIOUS`.
 * Safe to run again. Exits 0 when every value is on the current key, 1 otherwise.
 */
import { createDatabaseClient } from '@zappyo/database';

import { secretBoxFromConfig } from './common/crypto/index.js';
import { createLogger } from './common/logger/logger.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';
import { reencryptSecrets } from './secret-rotation/reencrypt-secrets.js';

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
const database = createDatabaseClient({ url: config.database.url, poolMax: 1 });
let exitCode = 0;
try {
  const results = await reencryptSecrets(database, secretBoxFromConfig(config.encryption));
  for (const result of results) {
    logger.info({ ...result, keyVersion: config.encryption.current.version }, 'secrets checked');
  }
  if (results.some((result) => result.changedMeanwhile > 0)) {
    logger.warn('some values changed while the script ran; run it again to confirm');
    exitCode = 1;
  }
} catch (error) {
  logger.error({ err: error }, 'the re-encryption failed');
  exitCode = 1;
} finally {
  await database.$disconnect();
}
process.exit(exitCode);
