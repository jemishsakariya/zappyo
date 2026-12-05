/**
 * The seed's settings, read from the environment (or the repository's .env in development).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

export interface SeedEnvironment {
  databaseUrl: string;
  /** Email of the first Super Admin. Without it the admin step is skipped. */
  seedAdminEmail: string | undefined;
  adminOrigin: string;
}

export function readSeedEnvironment(): SeedEnvironment {
  const envFile = path.resolve(import.meta.dirname, '../../../../../.env');
  if (process.env.DATABASE_URL === undefined && existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const databaseUrl = process.env.DATABASE_URL;
  const adminOrigin = process.env.ADMIN_ORIGIN;
  if (databaseUrl === undefined || adminOrigin === undefined) {
    throw new Error('DATABASE_URL and ADMIN_ORIGIN must be set. Copy .env.example to .env.');
  }
  const email = process.env.SEED_ADMIN_EMAIL?.trim();
  return { databaseUrl, adminOrigin, seedAdminEmail: email === '' ? undefined : email };
}
