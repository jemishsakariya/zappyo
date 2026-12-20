/**
 * P8-BE-17: the app role (decision BE-0044). On a fresh copy of the migrated test database, the setup gives
 * a role exactly the rights the API and the worker need: rows of every table, sequences, temporary tables,
 * advisory locks and the partition functions, and nothing that changes the schema. Roles belong to the whole
 * PostgreSQL server, which other test runs share, so each run uses its own role name and drops it after.
 */
import { randomBytes } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { createIsolatedDatabase, type IsolatedDatabase } from '../testing/index.js';

import { APP_SCHEMAS, AppRoleSetupError, setUpAppDatabaseRole } from './app-role.js';

const ROLE = `zappyo_app_test_${randomBytes(4).toString('hex')}`;
const PASSWORD = randomBytes(24).toString('hex');
/** PostgreSQL's "insufficient_privilege", the answer to everything the role may not do. */
const INSUFFICIENT_PRIVILEGE = '42501';

let isolated: IsolatedDatabase;
let owner: pg.Client;
let app: pg.Client;
let firstReport: Awaited<ReturnType<typeof setUpAppDatabaseRole>>;

function appUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.username = ROLE;
  url.password = PASSWORD;
  return url.toString();
}

/** Run SQL on the server's maintenance database (roles are server-wide). */
async function onMaintenanceDatabase(databaseUrl: string, sql: string): Promise<void> {
  const url = new URL(databaseUrl);
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** The SQLSTATE of the error a statement fails with; throws when it succeeds. */
async function errorCodeOf(client: pg.Client, sql: string): Promise<string> {
  try {
    await client.query(sql);
  } catch (error: unknown) {
    return error instanceof Error && 'code' in error ? String(error.code) : 'no code';
  }
  throw new Error(`Expected the database to refuse: ${sql}`);
}

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  owner = new pg.Client({ connectionString: isolated.url });
  await owner.connect();
  // A table the owner made before the setup, with a sequence behind its id.
  await owner.query(
    'CREATE TABLE role_check_before (id bigserial PRIMARY KEY, name text NOT NULL)',
  );
  firstReport = await setUpAppDatabaseRole(isolated.url, { role: ROLE, password: PASSWORD });
  app = new pg.Client({ connectionString: appUrl(isolated.url) });
  await app.connect();
});

afterAll(async () => {
  await app.end();
  await owner.end();
  await isolated.drop();
  // The role's rights lived only in the database just dropped, so nothing else holds on to it.
  await onMaintenanceDatabase(isolated.url, `DROP ROLE IF EXISTS ${ROLE}`);
});

describe('setUpAppDatabaseRole', () => {
  it('creates a login role that is not a superuser, owns nothing and signs in with the password', async () => {
    const { rows } = await owner.query<{
      rolsuper: boolean;
      rolcreatedb: boolean;
      rolcreaterole: boolean;
      rolbypassrls: boolean;
      owned: number;
    }>(
      `SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
              (SELECT count(*)::int FROM pg_class WHERE relowner = pg_roles.oid) AS owned
         FROM pg_roles WHERE rolname = $1`,
      [ROLE],
    );

    expect(firstReport).toEqual({ role: ROLE, created: true });
    expect(rows).toEqual([
      { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false, owned: 0 },
    ]);
    const { rows: who } = await app.query<{ user: string }>('SELECT current_user AS user');
    expect(who).toEqual([{ user: ROLE }]);
  });

  it('runs again without error and keeps the role usable', async () => {
    const again = await setUpAppDatabaseRole(isolated.url, { role: ROLE, password: PASSWORD });
    const fresh = new pg.Client({ connectionString: appUrl(isolated.url) });
    await fresh.connect();
    const { rows } = await fresh.query<{ one: number }>('SELECT 1 AS one');
    await fresh.end();

    expect(again).toEqual({ role: ROLE, created: false });
    expect(rows).toEqual([{ one: 1 }]);
  });

  it('lets the role select, insert, update and delete rows, with the triggers they fire', async () => {
    const { rows } = await app.query<{ id: string }>(
      `INSERT INTO tags (id, slug, name, updated_at)
       VALUES (gen_random_uuid(), 'role-check', 'Role check', now()) RETURNING id`,
    );
    const tagId = rows[0]?.id ?? '';
    // Renaming a tag fires tags_renamed_search_keywords; deleting it, tags_deleted_rows_pointing_at.
    await app.query("UPDATE tags SET name = 'Role check renamed' WHERE id = $1", [tagId]);
    const { rows: read } = await app.query('SELECT name FROM tags WHERE id = $1', [tagId]);
    const deleted = await app.query('DELETE FROM tags WHERE id = $1', [tagId]);

    expect(read).toEqual([{ name: 'Role check renamed' }]);
    expect(deleted.rowCount).toBe(1);
  });

  it('lets the role use the sequence behind an id', async () => {
    const { rows } = await app.query<{ id: string }>(
      "INSERT INTO role_check_before (name) VALUES ('a'), ('b') RETURNING id",
    );

    expect(rows.map((row) => Number(row.id))).toEqual([1, 2]);
  });

  it('lets the role make a temporary table and take an advisory lock, as the worker and API do', async () => {
    await app.query('BEGIN');
    await app.query("SELECT pg_advisory_xact_lock(hashtext('zappyo:role-check'))");
    await app.query('CREATE TEMPORARY TABLE role_check_temp ON COMMIT DROP AS SELECT 1 AS one');
    const { rows } = await app.query('SELECT one FROM role_check_temp');
    await app.query('COMMIT');

    expect(rows).toEqual([{ one: 1 }]);
  });

  it('refuses to create, alter, drop or truncate a table', async () => {
    expect(await errorCodeOf(app, 'CREATE TABLE public.role_check_new (id int)')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await errorCodeOf(app, 'CREATE TABLE analytics.role_check_new (id int)')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await errorCodeOf(app, 'ALTER TABLE tags ADD COLUMN role_check int')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await errorCodeOf(app, 'DROP TABLE role_check_before')).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await errorCodeOf(app, 'TRUNCATE tags')).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await errorCodeOf(app, 'CREATE INDEX role_check_idx ON tags (name)')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
  });

  it('keeps the migration history from the role', async () => {
    expect(await errorCodeOf(app, 'SELECT count(*) FROM _prisma_migrations')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
  });

  it('lets the role make, fill, read and drop analytics day partitions through the functions', async () => {
    const [created] = (
      await app.query<{ created: number }>(
        "SELECT analytics.create_event_partitions('2031-03-01'::date, 2) AS created",
      )
    ).rows;
    await app.query(
      `INSERT INTO analytics.analytics_events
         (id, occurred_at, received_at, event_name, device, country, traffic_source,
          is_suspected_bot, properties)
       VALUES (gen_random_uuid(), '2031-03-01T10:00:00Z', now(), 'page_view', 'DESKTOP', 'UNKNOWN',
               'DIRECT', false, '{}'::jsonb)`,
    );
    const { rows: counted } = await app.query<{ events: number }>(
      "SELECT count(*)::int AS events FROM analytics.analytics_events WHERE occurred_at >= '2031-03-01'",
    );
    const { rows: owners } = await owner.query<{ owner: string }>(
      `SELECT pg_get_userbyid(relowner) AS owner FROM pg_class
        WHERE relname = 'analytics_events_20310301'`,
    );
    const [dropped] = (
      await app.query<{ dropped: boolean }>(
        "SELECT analytics.drop_event_partition('2031-03-01'::date) AS dropped",
      )
    ).rows;

    expect(created).toEqual({ created: 2 });
    expect(counted).toEqual([{ events: 1 }]);
    expect(owners).toEqual([{ owner: new URL(isolated.url).username }]);
    expect(dropped).toEqual({ dropped: true });
  });

  it('gives the role the tables and sequences the owner adds later', async () => {
    await owner.query(
      'CREATE TABLE role_check_later (id bigserial PRIMARY KEY, name text NOT NULL)',
    );
    await owner.query('CREATE TABLE analytics.role_check_later (id int PRIMARY KEY)');

    const { rows } = await app.query<{ id: string }>(
      "INSERT INTO role_check_later (name) VALUES ('later') RETURNING id",
    );
    await app.query('UPDATE role_check_later SET name = $1', ['changed']);
    await app.query('INSERT INTO analytics.role_check_later (id) VALUES (1)');
    const deleted = await app.query('DELETE FROM role_check_later');

    expect(rows).toEqual([{ id: '1' }]);
    expect(deleted.rowCount).toBe(1);
    expect(await errorCodeOf(app, 'TRUNCATE role_check_later')).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it('covers every schema the migrations made', async () => {
    const { rows } = await owner.query<{ name: string }>(
      `SELECT nspname AS name FROM pg_namespace
        WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
          AND nspname NOT LIKE 'pg_temp_%' AND nspname NOT LIKE 'pg_toast_temp_%'
        ORDER BY 1`,
    );

    expect(rows.map((row) => row.name)).toEqual([...APP_SCHEMAS].sort());
  });

  it('refuses to run when connected as the app role itself', async () => {
    await expect(
      setUpAppDatabaseRole(appUrl(isolated.url), { role: ROLE, password: PASSWORD }),
    ).rejects.toThrow(AppRoleSetupError);
  });
});
