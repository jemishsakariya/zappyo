/**
 * Entry of the migrate image: `node dist/main.js [setup | first-admin | status]` (commands.ts).
 */
import { setUpAppDatabaseRole } from '@zappyo/database';

import { applyMigrations, checkMigrations } from './prisma-cli.js';
import { parseCommand, runCommand, seedFirstAdminAt, seedReferenceDataAt } from './commands.js';
import { readEnvironment } from './config/config.js';
import { setUpStorage } from './storage-setup.js';

const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const environment = readEnvironment();

try {
  await runCommand(parseCommand(process.argv[2]), {
    environment,
    write,
    applyMigrations: (databaseUrl) => applyMigrations(databaseUrl, environment),
    checkMigrations: (databaseUrl) => checkMigrations(databaseUrl, environment),
    setUpAppRole: (databaseUrl, password) => setUpAppDatabaseRole(databaseUrl, { password }),
    setUpStorage,
    seedReferenceData: seedReferenceDataAt,
    seedFirstAdmin: seedFirstAdminAt,
  });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
