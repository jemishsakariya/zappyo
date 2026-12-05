/**
 * Prisma CLI configuration (migrate, generate, seed). The connection URL comes from DATABASE_URL, read
 * from the environment or, in development, from the repository's .env file.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { defineConfig } from 'prisma/config';

const envFile = path.resolve(import.meta.dirname, '../../.env');
if (process.env.DATABASE_URL === undefined && existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --conditions=@zappyo/source prisma/seed/seed.ts',
  },
  // `prisma generate` works without a database, so the URL may be missing there.
  ...(url === undefined ? {} : { datasource: { url } }),
});
