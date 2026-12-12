/**
 * Games in browser tests: creating a draft game through the API as the signed-in admin, putting it in
 * categories and tags, reading it back, and moving it to the bin after the test
 * (`test.afterEach(deleteTestGames)`, declared before `deleteTestCategories`: a category with games
 * cannot be deleted without a target).
 */
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { z } from 'zod';

import { csrfToken } from './categories';
import { requiredEnv } from './test-env';
import { ADMIN_TEST_ORIGIN } from './test-servers';

const GameSchema = z.object({
  data: z.object({
    id: z.string(),
    gameKey: z.string(),
    updatedAt: z.string(),
    slug: z.string(),
    status: z.string(),
    integrationMethod: z.string(),
    primaryCategoryId: z.string().nullable(),
    categories: z.array(z.object({ id: z.string(), name: z.string() })),
    tags: z.array(z.object({ id: z.string(), name: z.string() })),
    media: z.array(
      z.object({ role: z.string(), sortOrder: z.number(), asset: z.object({ id: z.string() }) }),
    ),
  }),
});

export type TestGame = z.infer<typeof GameSchema>['data'];

/** The ids of the games each page's test made, to move to the bin when the test ends. */
const madeBy = new WeakMap<Page, Set<string>>();

/** Creates a draft game and puts it in these categories, the first one primary, with these tags. */
export async function createTestGame(
  page: Page,
  title: string,
  categoryIds: readonly string[],
  tagIds: readonly string[] = [],
): Promise<TestGame> {
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  const created = await page.request.post('/api/v1/admin/games', {
    headers,
    data: { title, integrationMethod: 'ZIP_UPLOAD' },
  });
  expect(created.status()).toBe(201);
  const game = GameSchema.parse(await created.json()).data;
  trackTestGame(page, game.id);

  const changed = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers,
    data: {
      categoryIds,
      primaryCategoryId: categoryIds[0] ?? null,
      tagIds,
      updatedAt: game.updatedAt,
    },
  });
  expect(changed.status()).toBe(200);
  return GameSchema.parse(await changed.json()).data;
}

/** Moves a game the test made in the browser (not through `createTestGame`) to the bin after it too. */
export function trackTestGame(page: Page, gameId: string): void {
  const ids = madeBy.get(page) ?? new Set<string>();
  ids.add(gameId);
  madeBy.set(page, ids);
}

/**
 * Marks a test game published straight in PostgreSQL, as an external game whose address passed its check
 * (a published game needs something to play: `games_published_is_playable_check`). The API publishes only
 * a game that meets every publish requirement; screens that only show a published game's state use this.
 */
export async function markTestGamePublished(gameId: string): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    const updated = await client.query(
      `update games
          set status = 'PUBLISHED', published_at = now(), integration_method = 'EXTERNAL_URL',
              external_url = 'https://games.example.test/live/', external_check_status = 'VALID'
        where id = $1`,
      [gameId],
    );
    expect(updated.rowCount).toBe(1);
  } finally {
    await client.end();
  }
}

/** Reads a game as the admin panel sees it. */
export async function readTestGame(page: Page, gameId: string): Promise<TestGame> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}`);
  expect(response.status()).toBe(200);
  return GameSchema.parse(await response.json()).data;
}

/** Moves the games the test made to the bin. */
export async function deleteTestGames({ page }: { page: Page }): Promise<void> {
  const ids = madeBy.get(page);
  if (ids === undefined || ids.size === 0) {
    return;
  }
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  for (const id of [...ids]) {
    const response = await page.request.delete(`/api/v1/admin/games/${id}`, { headers });
    expect([204, 404], `moving game ${id} to the bin`).toContain(response.status());
    ids.delete(id);
  }
}

/** Runs one statement on the test database. */
async function runSql(sql: string, values: readonly unknown[]): Promise<number> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return (await client.query(sql, [...values])).rowCount ?? 0;
  } finally {
    await client.end();
  }
}

/**
 * Gives a draft test game (made with a primary category) every publish requirement but something to play,
 * through the API as the admin: the descriptions, the licence and its confirmation, the devices, the player
 * settings saved once, and `imageId` as icon and thumbnail. `external` also switches it to an external
 * address, marked as checked straight in PostgreSQL so no outside site is asked.
 */
export async function fillPublishRequirements(
  page: Page,
  gameId: string,
  imageId: string,
  { external }: { external: boolean },
): Promise<void> {
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  const loaded = await readTestGame(page, gameId);
  const fields = await page.request.patch(`/api/v1/admin/games/${gameId}`, {
    headers,
    data: {
      shortDescription: 'A short race around the block.',
      longDescriptionHtml: '<p>Race the clock around the block.</p>',
      licenseInfo: 'Made for the tests of this project.',
      isLicenseConfirmed: true,
      supportedDevices: ['DESKTOP', 'PHONE'],
      ...(external ? { integrationMethod: 'EXTERNAL_URL' } : {}),
      updatedAt: loaded.updatedAt,
    },
  });
  expect(fields.status()).toBe(200);
  const afterFields = GameSchema.parse(await fields.json()).data;

  const media = await page.request.put(`/api/v1/admin/games/${gameId}/media`, {
    headers,
    data: {
      updatedAt: afterFields.updatedAt,
      items: [
        { role: 'ICON', mediaAssetId: imageId },
        { role: 'THUMBNAIL', mediaAssetId: imageId },
      ],
    },
  });
  expect(media.status()).toBe(200);

  const config = await page.request.get(`/api/v1/admin/games/${gameId}/runtime-config`);
  expect(config.status()).toBe(200);
  const saved = await page.request.put(`/api/v1/admin/games/${gameId}/runtime-config`, {
    headers,
    data: z.object({ data: z.record(z.string(), z.unknown()) }).parse(await config.json()).data,
  });
  expect(saved.status()).toBe(200);

  if (external) {
    expect(
      await runSql(
        `update games
            set external_url = 'https://games.example.test/ready/', external_check_status = 'VALID',
                external_checked_at = now()
          where id = $1`,
        [gameId],
      ),
    ).toBe(1);
  }
}

/** What `GET …/publish-check` says the game still misses. */
export async function missingForPublish(page: Page, gameId: string): Promise<string[]> {
  const check = await page.request.get(`/api/v1/admin/games/${gameId}/publish-check`);
  expect(check.status()).toBe(200);
  return z.object({ data: z.object({ missing: z.array(z.string()) }) }).parse(await check.json())
    .data.missing;
}

/** A draft test game that meets every publish requirement, playing a checked external address. */
export async function makeTestGameReady(
  page: Page,
  gameId: string,
  imageId: string,
): Promise<void> {
  await fillPublishRequirements(page, gameId, imageId, { external: true });
  expect(await missingForPublish(page, gameId)).toEqual([]);
}
