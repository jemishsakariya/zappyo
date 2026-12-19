/**
 * The migrate image's commands (decision 0031 section 3, BE-0036):
 *
 * - `setup` (what Compose runs before the API and the worker start, on every deploy): prepare storage, apply
 *   the database migrations with `prisma migrate deploy`, create or update the app role `zappyo_app` the API
 *   and the worker connect as (BE-0044), then load the reference data. Each part is safe to repeat. It never loads demo data: the demo seed is not in this image (decision 0024).
 * - `first-admin`: invite the first Super Admin (`SEED_ADMIN_EMAIL`) and print the one-time link. Run by
 *   hand once, with `docker compose run --rm migrate first-admin`.
 * - `status`: check that every migration is applied, changing nothing (`prisma migrate status`). Used by
 *   `pnpm docker:smoke`, and by hand to see whether a database is up to date.
 */
import { APP_DATABASE_ROLE, createDatabaseClient } from '@zappyo/database';
import { seedFirstAdminWithReport, seedReferenceData } from '@zappyo/database/seed';

import { parseDatabaseConfig, parseFirstAdminConfig, parseSetupConfig } from './config/config.js';
import type { setUpStorage } from './storage-setup.js';

export const MIGRATE_COMMANDS = ['setup', 'first-admin', 'status'] as const;
export type MigrateCommand = (typeof MIGRATE_COMMANDS)[number];

/** What the commands need from the outside world, so tests can replace each part. */
export interface MigrateDependencies {
  environment: Record<string, string | undefined>;
  write: (line: string) => void;
  /** Runs `prisma migrate deploy`; resolves when it succeeded, rejects otherwise. */
  applyMigrations: (databaseUrl: string) => Promise<void>;
  /** Runs `prisma migrate status`; rejects when a migration is missing. */
  checkMigrations: (databaseUrl: string) => Promise<void>;
  /** Creates or updates the app role through the owner's connection (`setUpAppDatabaseRole`). */
  setUpAppRole: (databaseUrl: string, password: string) => Promise<{ created: boolean }>;
  setUpStorage: typeof setUpStorage;
  seedReferenceData: (databaseUrl: string, write: (line: string) => void) => Promise<void>;
  seedFirstAdmin: (
    options: { databaseUrl: string; email: string; adminOrigin: string },
    write: (line: string) => void,
  ) => Promise<void>;
}

/** The command named on the command line; `setup` when none is given. */
export function parseCommand(argument: string | undefined): MigrateCommand {
  const command = argument ?? 'setup';
  const known = MIGRATE_COMMANDS.find((name) => name === command);
  if (known === undefined) {
    throw new Error(`Unknown command "${command}". Use one of: ${MIGRATE_COMMANDS.join(', ')}.`);
  }
  return known;
}

/** Run one command to the end. Throws on the first step that fails, so the container exits non-zero. */
export async function runCommand(
  command: MigrateCommand,
  dependencies: MigrateDependencies,
): Promise<void> {
  const { environment, write } = dependencies;
  if (command === 'first-admin') {
    const config = parseFirstAdminConfig(environment);
    await dependencies.seedFirstAdmin(config, write);
    return;
  }
  if (command === 'status') {
    await dependencies.checkMigrations(parseDatabaseConfig(environment).databaseUrl);
    return;
  }
  const config = parseSetupConfig(environment);
  await dependencies.setUpStorage(config, write);
  write('Database: applying migrations.');
  await dependencies.applyMigrations(config.databaseUrl);
  const role = await dependencies.setUpAppRole(config.databaseUrl, config.appDatabasePassword);
  write(
    `Database: ${role.created ? 'created' : 'updated'} the app role ${APP_DATABASE_ROLE} and its rights.`,
  );
  await dependencies.seedReferenceData(config.databaseUrl, write);
  write('Setup finished.');
}

/** Load the reference data through a short-lived connection. */
export async function seedReferenceDataAt(
  databaseUrl: string,
  write: (line: string) => void,
): Promise<void> {
  const database = createDatabaseClient({ url: databaseUrl, poolMax: 2 });
  try {
    await seedReferenceData(database, write);
  } finally {
    await database.$disconnect();
  }
}

/** Invite the first Super Admin through a short-lived connection. */
export async function seedFirstAdminAt(
  options: { databaseUrl: string; email: string; adminOrigin: string },
  write: (line: string) => void,
): Promise<void> {
  const database = createDatabaseClient({ url: options.databaseUrl, poolMax: 2 });
  try {
    await seedFirstAdminWithReport(
      database,
      { email: options.email, adminOrigin: options.adminOrigin },
      write,
    );
  } finally {
    await database.$disconnect();
  }
}
