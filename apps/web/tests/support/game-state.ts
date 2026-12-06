/**
 * Test helpers that create and publish a game by writing straight to PostgreSQL, standing in for the admin
 * panel until its game screens exist (P2-AD). Each game has its own slug and key, so tests can run side by
 * side; `removeGame` deletes everything a helper made.
 */
import { randomBytes } from 'node:crypto';

import pg from 'pg';

function databaseUrl(): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env['DATABASE_URL'];
  if (value === undefined || value === '') {
    throw new Error('DATABASE_URL must be set for this test (see .env.example).');
  }
  return value;
}

/** A UUID version 7 (time first, then random bits), like the ids the API makes (decision 0013). */
export function uuidV7(): string {
  const bytes = randomBytes(16);
  const time = BigInt(Date.now());
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Number((time >> BigInt(8 * (5 - index))) & 0xffn);
  }
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f);
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type TestGame = {
  gameId: string;
  categoryId: string;
  slug: string;
  gameKey: string;
  buildId: string;
  title: string;
  categoryName: string;
};

async function withClient<Result>(work: (client: pg.Client) => Promise<Result>): Promise<Result> {
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** A draft HTML5 game with a ready active build (`index.html`), the SDK's `LIFECYCLE` and a category. */
export async function createDraftGame(): Promise<TestGame> {
  const suffix = randomBytes(5).toString('hex');
  const game: TestGame = {
    gameId: uuidV7(),
    categoryId: uuidV7(),
    slug: `star-catcher-${suffix}`,
    gameKey: `t${suffix}`,
    buildId: uuidV7(),
    title: `Star Catcher ${suffix}`,
    categoryName: `Arcade ${suffix}`,
  };
  await withClient(async (client) => {
    await client.query(
      `insert into categories (id, slug, name, updated_at) values ($1, $2, $3, now())`,
      [game.categoryId, `arcade-${suffix}`, game.categoryName],
    );
    await client.query(
      `insert into games (id, game_key, slug, title, short_description, integration_method, game_type,
         status, primary_category_id, supported_devices, updated_at)
       values ($1, $2, $3, $4, 'Catch the falling stars.', 'ZIP_UPLOAD', 'HTML5', 'DRAFT', $5,
         array['DESKTOP', 'TABLET', 'PHONE'], now())`,
      [game.gameId, game.gameKey, game.slug, game.title, game.categoryId],
    );
    await client.query(
      `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
         detected_game_type, updated_at)
       values ($1, $2, 1, 'READY', 'games/unused/', 'index.html', 'HTML5', now())`,
      [game.buildId, game.gameId],
    );
    await client.query(`update games set active_build_id = $1 where id = $2`, [
      game.buildId,
      game.gameId,
    ]);
    await client.query(
      `insert into game_runtime_configs (id, game_id, aspect_ratio, sdk_capabilities, updated_at)
       values ($1, $2, '3:2', array['LIFECYCLE'], now())`,
      [uuidV7(), game.gameId],
    );
  });
  return game;
}

/** Publishes the game, as the publish button does (without the checks the test does not need). */
export async function publishGame(game: TestGame): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update games set status = 'PUBLISHED', published_at = now(), updated_at = now() where id = $1`,
      [game.gameId],
    );
  });
}

/** Deletes the game, its build, configuration and category. */
export async function removeGame(game: TestGame): Promise<void> {
  await withClient(async (client) => {
    await client.query(`update games set active_build_id = null, status = 'DRAFT' where id = $1`, [
      game.gameId,
    ]);
    await client.query(`delete from game_runtime_configs where game_id = $1`, [game.gameId]);
    await client.query(`delete from game_builds where game_id = $1`, [game.gameId]);
    await client.query(`delete from games where id = $1`, [game.gameId]);
    await client.query(`delete from categories where id = $1`, [game.categoryId]);
  });
}
