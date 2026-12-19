/**
 * The Games settings group in browser tests. It is one row shared by every test and every browser
 * project, which run at the same time: a test that changes it first takes a PostgreSQL advisory lock
 * (`holdGamesSettings`), so no other test saves the group in between, and puts the values back when it
 * ends, as the other tests expect an empty trusted domains list.
 */
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { z } from 'zod';

import { csrfToken } from './categories';
import { requiredEnv } from './test-env';
import { ADMIN_TEST_ORIGIN } from './test-servers';

const GroupSchema = z.object({
  data: z.object({
    values: z.object({
      trustedExternalDomains: z.array(z.string()),
      keptInactiveBuilds: z.number(),
      inactiveBuildMinAgeDays: z.number(),
    }),
    updatedAt: z.string().nullable(),
  }),
});

export type GamesSettingsGroup = z.infer<typeof GroupSchema>['data'];

/** Any number the tests agree on: the lock of the Games settings group. */
const GAMES_SETTINGS_LOCK = 26_2026;

/** Waits for the Games settings lock and holds it; the function it gives releases it. */
export async function holdGamesSettings(): Promise<() => Promise<void>> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  await client.query('select pg_advisory_lock($1)', [GAMES_SETTINGS_LOCK]);
  return async () => {
    try {
      await client.query('select pg_advisory_unlock($1)', [GAMES_SETTINGS_LOCK]);
    } finally {
      await client.end();
    }
  };
}

/** The Games settings as the API gives them. */
export async function readGamesSettings(page: Page): Promise<GamesSettingsGroup> {
  const response = await page.request.get('/api/v1/admin/settings/games');
  expect(response.status()).toBe(200);
  return GroupSchema.parse(await response.json()).data;
}

/** Saves these values over whatever the group holds now. */
export async function writeGamesSettings(
  page: Page,
  values: GamesSettingsGroup['values'],
): Promise<GamesSettingsGroup> {
  const { updatedAt } = await readGamesSettings(page);
  const response = await page.request.put('/api/v1/admin/settings/games', {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { values, updatedAt },
  });
  expect(response.status()).toBe(200);
  return GroupSchema.parse(await response.json()).data;
}

/**
 * The settings groups the browser tests change (P6-AD-10, P7-AD-07, P7-AD-08, P7-AD-11, P8-AD-17), each
 * with its own lock number. `games` shares the Games settings lock: the player defaults are saved in that
 * group.
 */
const GROUP_LOCKS = {
  submissions: 26_2027,
  email: 26_2028,
  contact: 26_2029,
  general: 27_2001,
  maintenance: 27_2002,
  uploads: 27_2003,
  analytics: 27_2004,
  features: 27_2005,
  branding: 27_2006,
  consent: 28_2001,
  games: GAMES_SETTINGS_LOCK,
} as const;
export type LockedSettingsGroup = keyof typeof GROUP_LOCKS;

const ValuesSchema = z.object({
  data: z.object({ values: z.record(z.string(), z.unknown()), updatedAt: z.string().nullable() }),
});

/** Waits for the lock of a settings group and holds it; the function it gives releases it. */
export async function holdSettingsGroup(group: LockedSettingsGroup): Promise<() => Promise<void>> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  await client.query('select pg_advisory_lock($1)', [GROUP_LOCKS[group]]);
  return async () => {
    try {
      await client.query('select pg_advisory_unlock($1)', [GROUP_LOCKS[group]]);
    } finally {
      await client.end();
    }
  };
}

/** A settings group's values as the API gives them. */
export async function readSettingsValues(
  page: Page,
  group: LockedSettingsGroup,
): Promise<Record<string, unknown>> {
  const response = await page.request.get(`/api/v1/admin/settings/${group}`);
  expect(response.status()).toBe(200);
  return ValuesSchema.parse(await response.json()).data.values;
}

/** Saves these values over whatever the group holds now. */
export async function writeSettingsValues(
  page: Page,
  group: LockedSettingsGroup,
  values: Record<string, unknown>,
): Promise<void> {
  const current = await page.request.get(`/api/v1/admin/settings/${group}`);
  const { updatedAt } = ValuesSchema.parse(await current.json()).data;
  const response = await page.request.put(`/api/v1/admin/settings/${group}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { values, updatedAt },
  });
  expect(response.status(), await response.text()).toBe(200);
}
