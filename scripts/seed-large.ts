/**
 * `pnpm db:seed:large`: writes the large test catalogue (P8-BE-06) into a scratch database, for query plans,
 * load tests and the admin panel's large-catalogue check (kyp/backend/performance.md section 2).
 *
 *   pnpm db:seed:large                       5,000 games and 365 days into zappyo_perf
 *   pnpm db:seed:large -- --games 2000 --days 90 --database zappyo_perf_small
 *   pnpm db:seed:large -- --fresh            drop zappyo_perf and write it again
 *   pnpm db:seed:large -- --pictures         also upload the 16 shared pictures to the media bucket
 *   pnpm db:seed:large -- --admin-session    also open a session for the load-test admin, print its token
 *   pnpm db:seed:large -- --drop             drop zappyo_perf and stop
 *
 * A database that already holds the catalogue is left as it is (only `--pictures` and `--admin-session`
 * act), so the command is safe to run again.
 *
 * It creates the scratch database on the same PostgreSQL server as DATABASE_URL, applies every migration,
 * loads the reference data (permissions, roles, settings, homepage, menus) and then the catalogue. It never
 * touches the database DATABASE_URL names, a test database, or a server with NODE_ENV=production.
 */
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

import { createDatabaseClient } from '@zappyo/database';
import { seedReferenceData } from '@zappyo/database/seed';
import {
  LARGE_CATALOGUE_PICTURE_HUES,
  largeCataloguePictureKey,
  seedLargeCatalogue,
} from '@zappyo/database/testing';
import { createStorage, parseStorageConfig } from '@zappyo/storage';
import pg from 'pg';
import sharp from 'sharp';
import { z } from 'zod';

import { demoArtSvg } from './src/demo/demo-art.js';
import {
  createLoadTestAdminSession,
  LOAD_TEST_ADMIN_EMAIL,
} from './src/large-seed/load-test-admin.js';
import {
  parseLargeSeedOptions,
  scratchDatabaseUrl,
  type LargeSeedOptions,
} from './src/large-seed/large-seed-options.js';
import { readAllEnv } from './src/lib/env.js';

const run = promisify(execFile);
const DATABASE_PACKAGE = path.resolve(import.meta.dirname, '../packages/database');
const PRISMA_CLI = createRequire(path.join(DATABASE_PACKAGE, 'package.json')).resolve(
  'prisma/build/index.js',
);

const EnvSchema = z.object({
  NODE_ENV: z.string().default('development'),
  DATABASE_URL: z.url(),
  DATABASE_TEST_URL: z.url().optional(),
});

const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** Runs one statement on the server's maintenance database, where databases are made and dropped. */
async function onMaintenanceDatabase(url: string, statement: string): Promise<number> {
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    const result = await client.query(statement);
    return result.rowCount ?? 0;
  } finally {
    await client.end();
  }
}

/** Makes the scratch database if it is missing, applies the migrations and the reference data. */
async function prepareScratchDatabase(
  url: string,
  options: LargeSeedOptions,
  environment: Record<string, string | undefined>,
): Promise<void> {
  const exists = await onMaintenanceDatabase(
    url,
    `SELECT 1 FROM pg_database WHERE datname = '${options.database}'`,
  );
  if (exists === 0) {
    await onMaintenanceDatabase(url, `CREATE DATABASE ${options.database}`);
    write(`Created the scratch database ${options.database}.`);
  }
  await run(process.execPath, [PRISMA_CLI, 'migrate', 'deploy'], {
    cwd: DATABASE_PACKAGE,
    env: { ...environment, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  write('Migrations applied.');
  const database = createDatabaseClient({ url, poolMax: 2 });
  try {
    await seedReferenceData(database, (line) => write(`  ${line}`));
  } finally {
    await database.$disconnect();
  }
}

/** Draws and uploads the shared pictures every icon and thumbnail of the catalogue points at. */
async function uploadPictures(environment: Record<string, string | undefined>): Promise<void> {
  const storage = createStorage(parseStorageConfig(environment));
  for (const hue of LARGE_CATALOGUE_PICTURE_HUES) {
    const svg = Buffer.from(demoArtSvg('ICON', hue, hue + 1));
    for (const width of [128, 512] as const) {
      const body = await sharp(svg).resize(width, width).webp({ quality: 70 }).toBuffer();
      await storage.putObject('media', largeCataloguePictureKey(hue, width), body, {
        contentType: 'image/webp',
      });
    }
  }
  write(`Uploaded ${String(LARGE_CATALOGUE_PICTURE_HUES.length * 2)} shared pictures.`);
}

/** Writes the catalogue unless it is there already, then reports the rows and the database size. */
async function writeCatalogue(client: pg.Client, options: LargeSeedOptions): Promise<void> {
  const existing = await client.query<{ total: string }>('SELECT count(*) AS total FROM games');
  if (Number(existing.rows[0]?.total ?? 0) > 0) {
    write(
      `${options.database} already holds a catalogue; nothing written (use --fresh to rebuild it).`,
    );
    return;
  }
  const started = Date.now();
  const report = await seedLargeCatalogue(client, options, write);
  write(`Large catalogue written in ${String(Math.round((Date.now() - started) / 1000))} s:`);
  for (const [table, rows] of Object.entries(report)) {
    write(`  ${table}: ${rows.toLocaleString('en-GB')} rows`);
  }
  const size = await client.query<{ size: string }>(
    'SELECT pg_size_pretty(pg_database_size(current_database())) AS size',
  );
  write(`Database size: ${size.rows[0]?.size ?? 'unknown'}.`);
}

/** Opens a load-test admin session and prints what the k6 admin script needs. */
async function openAdminSession(client: pg.Client): Promise<void> {
  const session = await createLoadTestAdminSession(client);
  write(`Admin session for ${LOAD_TEST_ADMIN_EMAIL} (12 hours; scratch database only):`);
  write(`  ADMIN_SESSION_TOKEN=${session.token}`);
}

const environment = readAllEnv();
const env = EnvSchema.parse(environment);
const options = parseLargeSeedOptions(
  process.argv.slice(2).filter((argument) => argument !== '--'),
);
const url = scratchDatabaseUrl(env.DATABASE_URL, options.database, {
  nodeEnv: env.NODE_ENV,
  testUrl: env.DATABASE_TEST_URL,
});

if (options.drop || options.fresh) {
  await onMaintenanceDatabase(url, `DROP DATABASE IF EXISTS ${options.database} WITH (FORCE)`);
  write(`Dropped the scratch database ${options.database} (if it existed).`);
}
if (!options.drop) {
  await prepareScratchDatabase(url, options, environment);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await writeCatalogue(client, options);
    if (options.adminSession) {
      await openAdminSession(client);
    }
  } finally {
    await client.end();
  }
  if (options.pictures) {
    await uploadPictures(environment);
  }
  write(`Point the API at it with DATABASE_URL=${url.replace(/:[^:@/]+@/, ':***@')}`);
}
