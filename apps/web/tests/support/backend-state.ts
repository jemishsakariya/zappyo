/**
 * Test helpers that change what the API serves, by writing straight to PostgreSQL and Redis. They stand in
 * for an admin saving settings until the admin flow can be driven from these tests.
 */
import { Redis } from 'ioredis';
import pg from 'pg';

function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for this test (see .env.example).`);
  }
  return value;
}

/** The revalidation secret the website was started with. */
export function revalidateSecret(): string {
  return requiredEnv('REVALIDATE_SECRET');
}

/** Reads the stored site name (the `general` settings group). */
export async function readSiteName(): Promise<string> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const result = await client.query<{ site_name: string }>(
      `select value->>'siteName' as site_name from site_settings where group_key = 'general'`,
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('The general settings group is missing. Run pnpm db:seed.');
    }
    return row.site_name;
  } finally {
    await client.end();
  }
}

/** Drops the API's own cached copy of the public settings, as an admin save does. */
export async function dropCachedPublicSettings(): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    const keys = await redis.keys('zappyo:*:cache:settings:public:v*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } finally {
    redis.disconnect();
  }
}

/**
 * Stores a new site name and drops the API's own cached copy of the public settings, as an admin save
 * does. The website's cache is left alone: that is what the tests check.
 */
export async function storeSiteName(siteName: string): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query(
      `update site_settings set value = jsonb_set(value, '{siteName}', to_jsonb($1::text)), updated_at = now()
       where group_key = 'general'`,
      [siteName],
    );
  } finally {
    await client.end();
  }
  await dropCachedPublicSettings();
}

/** The stored `maintenance` settings group, as JSON text, to put back after a test. */
export async function readMaintenanceSettings(): Promise<string> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const result = await client.query<{ value: string }>(
      `select value::text as value from site_settings where group_key = 'maintenance'`,
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('The maintenance settings group is missing. Run pnpm db:seed.');
    }
    return row.value;
  } finally {
    await client.end();
  }
}

/**
 * Stores the `maintenance` settings group (JSON text) and drops the API's cached public settings, as an
 * admin save does: the API closes its visitor routes at once, the website's proxy within 30 seconds.
 */
export async function storeMaintenanceSettings(value: string): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query(
      `update site_settings set value = $1::jsonb, updated_at = now() where group_key = 'maintenance'`,
      [value],
    );
  } finally {
    await client.end();
  }
  await dropCachedPublicSettings();
}
