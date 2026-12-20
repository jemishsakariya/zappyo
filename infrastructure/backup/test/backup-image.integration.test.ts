/**
 * The backup image end to end (P8-PL-07, decision 0033): the built image runs each command against its own
 * PostgreSQL and Garage (test/support/services.ts), with the off-server store stood in by a bucket only its
 * own key can reach. The steps run in order and build on each other, like the days of a real server: a
 * first daily backup with old dumps already in the store, a second one after files changed, a failed run, a
 * dump before a deploy, then the restores.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { ObjectHeaders, Storage } from '@zappyo/storage';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import {
  dockerOutput,
  filesInVolume,
  modifiedSecondsInVolume,
  runBackup,
  type BackupRunOptions,
  type CommandResult,
} from './support/docker.js';
import {
  sql,
  startTestServices,
  stopTestServices,
  storageForBucket,
  TEST_BUCKETS,
  type TestServices,
} from './support/services.js';

const PREFIX = 'test';
const MARKER = 'last-success';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The role the API and the worker connect as in production (BE-0044); its grants are in every dump. */
const APP_ROLE = 'backup_test_app';

/**
 * The database a production dump must carry whole: an extension, an append-only table, day partitions. And
 * the app role's grants, which a restore leaves out (the migrate step grants them again).
 */
const SOURCE_SCHEMA = `
CREATE ROLE ${APP_ROLE} LOGIN;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE};
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE games (id serial PRIMARY KEY, title text NOT NULL);
INSERT INTO games (title) SELECT 'Game ' || n FROM generate_series(1, 500) AS n;
CREATE TABLE audit_logs (id bigserial PRIMARY KEY, action text NOT NULL);
CREATE FUNCTION forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END $$;
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_update();
INSERT INTO audit_logs (action) SELECT 'action ' || n FROM generate_series(1, 50) AS n;
CREATE SCHEMA analytics;
CREATE TABLE analytics.analytics_events (occurred_at timestamptz NOT NULL, name text NOT NULL)
  PARTITION BY RANGE (occurred_at);
CREATE TABLE analytics.analytics_events_20261216 PARTITION OF analytics.analytics_events
  FOR VALUES FROM ('2026-12-16') TO ('2026-12-17');
CREATE TABLE analytics.analytics_events_20261217 PARTITION OF analytics.analytics_events
  FOR VALUES FROM ('2026-12-17') TO ('2026-12-18');
INSERT INTO analytics.analytics_events
  SELECT '2026-12-16'::timestamptz + n * interval '1 minute', 'game_launch' FROM generate_series(1, 2000) AS n;
`;

const FINGERPRINT = `SELECT concat_ws(' | ',
  (SELECT count(*) FROM games),
  (SELECT count(*) FROM audit_logs),
  (SELECT md5(string_agg(action, ',' ORDER BY id)) FROM audit_logs),
  (SELECT count(*) FROM analytics.analytics_events),
  (SELECT string_agg(c.relname, ',' ORDER BY c.relname) FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid),
  (SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'))`;

interface StoredFile {
  key: string;
  body: string;
  headers: ObjectHeaders;
}

/** Files with the headers the proxy serves them with: losing any of them would break a game. */
const GAME_FILES: StoredFile[] = [
  {
    key: 'games/k1/builds/b1/index.html',
    body: '<!doctype html><title>Game</title>',
    headers: { contentType: 'text/html; charset=utf-8', cacheControl: 'public, max-age=60' },
  },
  {
    key: 'games/k1/builds/b1/Build/game.wasm.br',
    body: 'compressed-wasm-bytes',
    headers: {
      contentType: 'application/wasm',
      contentEncoding: 'br',
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { isolation: 'on', 'checksum-sha256': 'a'.repeat(64) },
    },
  },
  {
    key: 'games/k1/builds/b1/delete-me.js',
    body: 'console.log(1)',
    headers: { contentType: 'text/javascript; charset=utf-8' },
  },
];
const MEDIA_FILE: StoredFile = {
  key: 'media/m1/card.webp',
  body: 'webp-bytes',
  headers: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' },
};

function utcDay(daysAgo: number, separator: '' | '-'): string {
  return new Date(Date.now() - daysAgo * DAY_MS)
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', separator);
}

function utcMonth(monthsAgo: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1))
    .toISOString()
    .slice(0, 7);
}

const dailyName = (daysAgo: number): string => `zappyo-${utcDay(daysAgo, '')}T031500Z.dump.age`;
const monthlyName = (monthsAgo: number): string => `zappyo-${utcMonth(monthsAgo)}.dump.age`;

async function keysUnder(storage: Storage, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  for await (const object of storage.listObjects('games', prefix)) {
    keys.push(object.key);
  }
  return keys.sort();
}

async function textOf(storage: Storage, key: string): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of await storage.getObjectStream('games', key)) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The headers of a stored object, in the shape they were written with. */
async function headersOf(storage: Storage, key: string): Promise<ObjectHeaders | null> {
  const info = await storage.headObject('games', key);
  if (info === null) {
    return null;
  }
  const metadata = Object.fromEntries(
    Object.entries(info.metadata).filter(([name]) => name !== 'mtime' && name !== 'btime'),
  );
  return {
    contentType: info.contentType ?? '',
    ...(info.contentEncoding === undefined ? {} : { contentEncoding: info.contentEncoding }),
    ...(info.cacheControl === undefined ? {} : { cacheControl: info.cacheControl }),
    ...(Object.keys(metadata).length === 0 ? {} : { metadata }),
  };
}

function expectSuccess(result: CommandResult): void {
  expect(result.stderr + result.stdout).not.toContain('error:');
  expect(result.status).toBe(0);
}

describe('the backup image', () => {
  let services: TestServices;
  let image: string;
  let identityDirectory: string;
  let identityFile: string;
  let games: Storage;
  let media: Storage;
  let offsite: Storage;
  let options: BackupRunOptions;

  const withEnvironment = (changes: Record<string, string>): BackupRunOptions => ({
    ...options,
    environment: { ...options.environment, ...changes },
  });

  beforeAll(async () => {
    image = inject('backupImage');
    services = await startTestServices();
    games = storageForBucket(services, TEST_BUCKETS.games, services.storageKey);
    media = storageForBucket(services, TEST_BUCKETS.media, services.storageKey);
    offsite = storageForBucket(services, TEST_BUCKETS.offsite, services.offsiteKey);

    const keyFile = dockerOutput(['run', '--rm', '--entrypoint', 'age-keygen', image]);
    const publicKey = /# public key: (age1[0-9a-z]+)/.exec(keyFile)?.[1] ?? '';
    identityDirectory = mkdtempSync(path.join(tmpdir(), 'zappyo-backup-test-'));
    identityFile = path.join(identityDirectory, 'identity.txt');
    // Readable by the image's user (uid 70); a throwaway test key.
    writeFileSync(identityFile, `${keyFile}\n`, { mode: 0o644 });

    sql(services, 'postgres', 'CREATE DATABASE source');
    sql(services, 'postgres', 'CREATE DATABASE restored');
    sql(services, 'source', SOURCE_SCHEMA);
    for (const file of GAME_FILES) {
      await games.putObject('games', file.key, file.body, file.headers);
    }
    await media.putObject('games', MEDIA_FILE.key, MEDIA_FILE.body, MEDIA_FILE.headers);

    const garageEndpoint = `http://${services.garage.container}:3900`;
    options = {
      image,
      network: services.network,
      stateVolume: services.stateVolume,
      workVolume: services.workVolume,
      environment: {
        PGHOST: services.postgres.container,
        PGUSER: 'postgres',
        PGPASSWORD: services.postgres.password,
        PGDATABASE: 'source',
        STORAGE_ENDPOINT: garageEndpoint,
        STORAGE_REGION: 'garage',
        STORAGE_ACCESS_KEY_ID: services.storageKey.id,
        STORAGE_SECRET_ACCESS_KEY: services.storageKey.secret,
        STORAGE_BUCKET_GAMES: TEST_BUCKETS.games,
        STORAGE_BUCKET_MEDIA: TEST_BUCKETS.media,
        BACKUP_AGE_RECIPIENTS: publicKey,
        BACKUP_S3_ENDPOINT: garageEndpoint,
        BACKUP_S3_REGION: 'garage',
        BACKUP_S3_BUCKET: TEST_BUCKETS.offsite,
        BACKUP_S3_PREFIX: PREFIX,
        BACKUP_S3_ACCESS_KEY_ID: services.offsiteKey.id,
        BACKUP_S3_SECRET_ACCESS_KEY: services.offsiteKey.secret,
      },
    };
  });

  afterAll(() => {
    games.close();
    media.close();
    offsite.close();
    stopTestServices(services);
    rmSync(identityDirectory, { recursive: true, force: true });
  });

  it('refuses to run without its settings, names them, and writes nothing', () => {
    const result = runBackup(
      ['backup'],
      withEnvironment({ BACKUP_AGE_RECIPIENTS: '', BACKUP_S3_BUCKET: '' }),
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('missing settings: BACKUP_S3_BUCKET');
    expect(result.stderr).not.toContain(services.offsiteKey.secret);
    expect(filesInVolume(image, services.stateVolume)).toEqual([]);
  });

  it('refuses a recipient that is not an age public key, before dumping anything', () => {
    const result = runBackup(['backup'], withEnvironment({ BACKUP_AGE_RECIPIENTS: 'not-a-key' }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('age refused a key in BACKUP_AGE_RECIPIENTS');
    expect(filesInVolume(image, services.workVolume)).toEqual([]);
  });

  it('dumps, encrypts and copies everything, applies the retention, then writes the marker', async () => {
    // The store as a server that has run for over a year would have it, plus a file nobody should delete.
    const seeded = [
      `${PREFIX}/database/daily/${dailyName(40)}`,
      `${PREFIX}/database/daily/${dailyName(10)}`,
      `${PREFIX}/database/daily/notes.txt`,
      ...Array.from(
        { length: 13 },
        (_, index) => `${PREFIX}/database/monthly/${monthlyName(index + 1)}`,
      ),
      `${PREFIX}/storage/games/deleted/${utcDay(31, '-')}/old.js`,
      `${PREFIX}/storage/games/deleted/${utcDay(29, '-')}/recent.js`,
    ];
    for (const key of seeded) {
      await offsite.putObject('games', key, 'seeded', { contentType: 'application/octet-stream' });
    }

    const result = runBackup(['backup'], options);

    expectSuccess(result);
    const dailies = await keysUnder(offsite, `${PREFIX}/database/daily/`);
    const newDaily = dailies.find(
      (key) => /T\d{6}Z\.dump\.age$/.test(key) && !seeded.includes(key),
    );
    expect(newDaily).toBeDefined();
    expect((await textOf(offsite, newDaily ?? '')).startsWith('age-encryption.org/v1')).toBe(true);
    expect(dailies).toContain(`${PREFIX}/database/daily/${dailyName(10)}`);
    expect(dailies).toContain(`${PREFIX}/database/daily/notes.txt`);
    expect(dailies).not.toContain(`${PREFIX}/database/daily/${dailyName(40)}`);

    const monthlies = await keysUnder(offsite, `${PREFIX}/database/monthly/`);
    expect(monthlies).toEqual(
      Array.from(
        { length: 12 },
        (_, index) => `${PREFIX}/database/monthly/${monthlyName(11 - index)}`,
      ),
    );

    const deleted = await keysUnder(offsite, `${PREFIX}/storage/games/deleted/`);
    expect(deleted).toEqual([`${PREFIX}/storage/games/deleted/${utcDay(29, '-')}/recent.js`]);

    for (const file of GAME_FILES) {
      const copied = `${PREFIX}/storage/games/current/${file.key}`;
      expect(await textOf(offsite, copied)).toBe(file.body);
      expect(await headersOf(offsite, copied)).toEqual(file.headers);
    }
    expect(await headersOf(offsite, `${PREFIX}/storage/media/current/${MEDIA_FILE.key}`)).toEqual(
      MEDIA_FILE.headers,
    );

    expect(filesInVolume(image, services.stateVolume)).toEqual([MARKER]);
    expect(filesInVolume(image, services.workVolume)).toEqual([]);
    expect(result.stdout).toContain('backup finished');
  });

  it('keeps a changed or deleted file for 30 days in a folder dated with the run', async () => {
    await games.putObject(
      'games',
      'games/k1/builds/b1/index.html',
      '<!doctype html><title>New</title>',
      {
        contentType: 'text/html; charset=utf-8',
        cacheControl: 'public, max-age=60',
      },
    );
    await games.deleteObject('games', 'games/k1/builds/b1/delete-me.js');

    expectSuccess(runBackup(['backup'], options));

    const current = await keysUnder(offsite, `${PREFIX}/storage/games/current/`);
    expect(current).not.toContain(
      `${PREFIX}/storage/games/current/games/k1/builds/b1/delete-me.js`,
    );
    expect(
      await textOf(offsite, `${PREFIX}/storage/games/current/games/k1/builds/b1/index.html`),
    ).toBe('<!doctype html><title>New</title>');
    const deleted = await keysUnder(offsite, `${PREFIX}/storage/games/deleted/`);
    const kept = deleted.filter((key) => !key.includes(utcDay(29, '-')));
    expect(kept.map((key) => key.replace(/deleted\/\d{4}-\d{2}-\d{2}\//, 'deleted/DAY/'))).toEqual([
      `${PREFIX}/storage/games/deleted/DAY/games/k1/builds/b1/delete-me.js`,
      `${PREFIX}/storage/games/deleted/DAY/games/k1/builds/b1/index.html`,
    ]);
    const oldPage = kept.find((key) => key.endsWith('index.html')) ?? '';
    expect(await textOf(offsite, oldPage)).toBe(GAME_FILES[0]?.body);
    expect(await headersOf(offsite, oldPage)).toEqual(GAME_FILES[0]?.headers);
  });

  it('exits non-zero, leaves the marker as it was and no dump behind when a step fails', () => {
    const markerBefore = modifiedSecondsInVolume(image, services.stateVolume, MARKER);

    const result = runBackup(
      ['backup'],
      withEnvironment({ BACKUP_S3_SECRET_ACCESS_KEY: 'f'.repeat(64) }),
    );

    expect(result.status).not.toBe(0);
    expect(markerBefore).not.toBeNull();
    expect(modifiedSecondsInVolume(image, services.stateVolume, MARKER)).toBe(markerBefore);
    expect(filesInVolume(image, services.workVolume)).toEqual([]);
  });

  it('dumps the database alone before a deploy, without touching the marker', async () => {
    const markerBefore = modifiedSecondsInVolume(image, services.stateVolume, MARKER);
    await new Promise((resolve) => setTimeout(resolve, 1100));

    expectSuccess(runBackup(['database'], options));

    expect(await keysUnder(offsite, `${PREFIX}/database/before-deploy/`)).toHaveLength(1);
    expect(modifiedSecondsInVolume(image, services.stateVolume, MARKER)).toBe(markerBefore);
  });

  it('lists the dumps, newest dated dump last before the monthly ones', () => {
    const result = runBackup(['list'], options);

    expectSuccess(result);
    const lines = result.stdout
      .split('\n')
      .filter((line) => /^(daily|before-deploy|monthly)\//.test(line));
    expect(lines.filter((line) => line.startsWith('monthly/'))).toHaveLength(12);
    expect(lines.at(-1)).toMatch(/^before-deploy\/zappyo-\d{8}T\d{6}Z\.dump\.age$/);
  });

  it('will not restore without the private key', () => {
    const result = runBackup(['restore-database'], withEnvironment({ PGDATABASE: 'restored' }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('cannot read the age identity file');
  });

  it('restores the newest dump into an empty database, every row, partition and trigger', () => {
    // A new server has no app role yet: its grants in the dump must not stop the restore.
    sql(services, 'source', `DROP OWNED BY ${APP_ROLE}`);
    sql(services, 'postgres', `DROP ROLE ${APP_ROLE}`);

    const result = runBackup(['restore-database', 'latest'], {
      ...withEnvironment({ PGDATABASE: 'restored' }),
      identityFile,
    });

    expectSuccess(result);
    expect(sql(services, 'restored', FINGERPRINT)).toBe(sql(services, 'source', FINGERPRINT));
    expect(() =>
      sql(services, 'restored', "UPDATE audit_logs SET action = 'changed' WHERE id = 1"),
    ).toThrow(/append-only/);
    expect(
      sql(services, 'restored', "SELECT relacl IS NULL FROM pg_class WHERE relname = 'games'"),
    ).toBe('t');
  });

  it('refuses to restore over a database that holds tables', () => {
    const result = runBackup(['restore-database', 'latest'], {
      ...withEnvironment({ PGDATABASE: 'restored' }),
      identityFile,
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('restore only into an empty database');
  });

  it('copies the buckets back into storage with every header the proxy serves', async () => {
    const restoredGames = storageForBucket(
      services,
      TEST_BUCKETS.restoredGames,
      services.storageKey,
    );
    const restoredMedia = storageForBucket(
      services,
      TEST_BUCKETS.restoredMedia,
      services.storageKey,
    );

    const result = runBackup(
      ['restore-storage'],
      withEnvironment({
        STORAGE_BUCKET_GAMES: TEST_BUCKETS.restoredGames,
        STORAGE_BUCKET_MEDIA: TEST_BUCKETS.restoredMedia,
      }),
    );

    expectSuccess(result);
    expect(await keysUnder(restoredGames, '')).toEqual([
      'games/k1/builds/b1/Build/game.wasm.br',
      'games/k1/builds/b1/index.html',
    ]);
    const wasm = GAME_FILES[1];
    expect(await headersOf(restoredGames, wasm?.key ?? '')).toEqual(wasm?.headers);
    expect(await textOf(restoredGames, wasm?.key ?? '')).toBe(wasm?.body);
    expect(await headersOf(restoredMedia, MEDIA_FILE.key)).toEqual(MEDIA_FILE.headers);
    restoredGames.close();
    restoredMedia.close();
  });
});
