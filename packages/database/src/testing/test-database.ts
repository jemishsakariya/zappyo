/**
 * Test databases (kyp/backend/testing.md section 2).
 *
 * Before an integration suite, `prepareTemplateDatabase()` builds a template database from the migration
 * files (never `db push`). Each package's suite gets its own template (`zappyo_test_api`, …) because
 * Turborepo runs the suites at the same time. Each test file then calls `createIsolatedDatabase()`, which copies that
 * template into a new, private database in a fraction of a second, so test files can run in parallel and
 * in any order without seeing each other's rows.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

import pg from 'pg';

import { createDatabaseClient } from '../client.js';
import { seedAdvertising, seedPermissionsAndRoles, seedSettings } from '../seed/index.js';

const run = promisify(execFile);
const PACKAGE_ROOT = path.resolve(import.meta.dirname, '../..');
const PRISMA_CLI = createRequire(import.meta.url).resolve('prisma/build/index.js');

/** PostgreSQL error "database is being accessed by other users", seen when two copies start at once. */
const OBJECT_IN_USE = '55006';

function databaseNameOf(url: string): string {
  const name = new URL(url).pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(name)) {
    throw new Error(`Test database names may use only a-z, 0-9 and "_": got "${name}".`);
  }
  return name;
}

function withDatabaseName(url: string, name: string): string {
  const copy = new URL(url);
  copy.pathname = `/${name}`;
  return copy.toString();
}

/** Run SQL on the server's maintenance database, where databases can be created and dropped. */
async function onMaintenanceDatabase(url: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: withDatabaseName(url, 'postgres') });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/**
 * Drop and re-create the template database `<test database>_<suite>`, apply every migration to it and
 * seed the reference data every environment has (permissions, built-in roles and default settings). Returns
 * the template's URL.
 */
export async function prepareTemplateDatabase(
  testDatabaseUrl: string,
  suite: string,
): Promise<string> {
  const name = `${databaseNameOf(testDatabaseUrl)}_${suite}`;
  const templateUrl = withDatabaseName(testDatabaseUrl, name);
  await onMaintenanceDatabase(templateUrl, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await onMaintenanceDatabase(templateUrl, `CREATE DATABASE ${name}`);
  await run(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
    cwd: PACKAGE_ROOT,
    // eslint-disable-next-line no-restricted-properties -- the Prisma CLI needs PATH and HOME from this process.
    env: { ...process.env, DATABASE_URL: templateUrl },
  });
  const template = createDatabaseClient({ url: templateUrl, poolMax: 1 });
  try {
    await seedPermissionsAndRoles(template);
    await seedSettings(template);
    await seedAdvertising(template);
  } finally {
    await template.$disconnect();
  }
  return templateUrl;
}

export interface IsolatedDatabase {
  /** Connection URL of the new database. */
  url: string;
  /** Delete the database. Call it after the test file. */
  drop(): Promise<void>;
}

/** Copy the migrated template into a new database that only the calling test file uses. */
export async function createIsolatedDatabase(templateUrl: string): Promise<IsolatedDatabase> {
  const template = databaseNameOf(templateUrl);
  const name = `${template}_${randomBytes(6).toString('hex')}`;

  for (let attempt = 1; ; attempt += 1) {
    try {
      await onMaintenanceDatabase(templateUrl, `CREATE DATABASE ${name} TEMPLATE ${template}`);
      break;
    } catch (error) {
      const isBusy = error instanceof Error && 'code' in error && error.code === OBJECT_IN_USE;
      if (!isBusy || attempt >= 20) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }

  return {
    url: withDatabaseName(templateUrl, name),
    drop: () => onMaintenanceDatabase(templateUrl, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
}
