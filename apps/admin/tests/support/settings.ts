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
