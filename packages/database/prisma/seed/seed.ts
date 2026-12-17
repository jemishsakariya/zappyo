/**
 * `pnpm db:seed`: loads the data every environment needs (kyp/backend/database-design.md section 15).
 * Safe to run any number of times. Production runs the same steps from the `migrate` image
 * (infrastructure/migrate).
 */
import { createDatabaseClient } from '../../src/client.js';
import { seedFirstAdminWithReport, seedReferenceData } from '../../src/seed/index.js';
import { readSeedEnvironment } from './lib/env.js';

const environment = readSeedEnvironment();
const database = createDatabaseClient({ url: environment.databaseUrl, poolMax: 2 });
const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

try {
  await seedReferenceData(database, write);
  if (environment.seedAdminEmail === undefined) {
    write('First admin: skipped (SEED_ADMIN_EMAIL is not set).');
  } else {
    await seedFirstAdminWithReport(
      database,
      { email: environment.seedAdminEmail, adminOrigin: environment.adminOrigin },
      write,
    );
  }
  write('Seed finished.');
} finally {
  await database.$disconnect();
}
