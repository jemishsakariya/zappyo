/**
 * Test helpers for the homepage (P3-FE-04). They give the homepage a layout of the test's own, with games
 * and categories of fixed names, by writing straight to PostgreSQL, as an admin saving the homepage would;
 * then they make the API's and the website's cached homepage stale. `restoreHomepage` puts the saved layout
 * back and `removeHomeContent` deletes everything a helper made.
 *
 * The games' slugs carry a random part, so a run never collides with another; titles and names are fixed,
 * so screenshots stay the same from run to run.
 */
import { randomBytes } from 'node:crypto';

import {
  HOMEPAGE_SECTION_SETTINGS,
  REVALIDATE_SECRET_HEADER,
  type HomepageSectionType,
} from '@zappyo/validation';
import type { APIRequestContext } from '@playwright/test';
import { Redis } from 'ioredis';
import pg from 'pg';

import { revalidateSecret } from './backend-state';
import { uuidV7 } from './game-state';

function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for this test (see .env.example).`);
  }
  return value;
}

async function withClient<Result>(work: (client: pg.Client) => Promise<Result>): Promise<Result> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** The categories the home content uses, with the prototype's hues. */
const CATEGORY_SPECS = [
  { name: 'Action', hue: 12 },
  { name: 'Puzzle', hue: 190 },
  { name: 'Racing', hue: 35 },
  { name: 'Arcade', hue: 300 },
] as const;

/** The games, in a fixed order; `category` is an index into `CATEGORY_SPECS`. */
const GAME_SPECS = [
  { title: 'Block Drop', category: 0, plays: 4_900_000 },
  { title: 'Neon Drift', category: 2, plays: 1_200_000 },
  { title: 'Pocket Golf', category: 3, plays: 133_000 },
  { title: 'Star Hopper', category: 3, plays: 98_000 },
  { title: 'Tower Siege', category: 0, plays: 45_000 },
  { title: 'Word Garden', category: 1, plays: 0 },
  { title: 'Pixel Rally', category: 2, plays: 0 },
  { title: 'Bubble Pop', category: 1, plays: 0 },
  { title: 'Moon Miner', category: 0, plays: 0 },
  { title: 'Jelly Jump', category: 3, plays: 0 },
  { title: 'River Raft', category: 1, plays: 0 },
  { title: 'Fruit Stack', category: 2, plays: 0 },
] as const;

export type HomeGame = { id: string; slug: string; title: string };

export type HomeContent = {
  suffix: string;
  categoryIds: string[];
  games: HomeGame[];
  mediaAssetId: string;
  buildIds: string[];
};

/**
 * Featured categories and published HTML5 games with fixed titles. The first game has a thumbnail record
 * whose file is never uploaded (under `media/tests/home-…/`): the test answers that image itself.
 */
export async function createHomeContent(): Promise<HomeContent> {
  const suffix = randomBytes(4).toString('hex');
  const content: HomeContent = {
    suffix,
    categoryIds: CATEGORY_SPECS.map(() => uuidV7()),
    games: GAME_SPECS.map((spec) => ({
      id: uuidV7(),
      slug: `${spec.title.toLowerCase().replace(/ /g, '-')}-${suffix}`,
      title: spec.title,
    })),
    mediaAssetId: uuidV7(),
    buildIds: GAME_SPECS.map(() => uuidV7()),
  };

  try {
    await insertHomeContent(content);
  } catch (error) {
    // Leave nothing half made behind.
    await removeHomeContent(content);
    throw error;
  }
  return content;
}

async function insertHomeContent(content: HomeContent): Promise<void> {
  const { suffix } = content;
  await withClient(async (client) => {
    for (const [index, spec] of CATEGORY_SPECS.entries()) {
      const gamesCount = GAME_SPECS.filter((game) => game.category === index).length;
      await client.query(
        `insert into categories (id, slug, name, color_hue, is_featured, sort_order, games_count, updated_at)
         values ($1, $2, $3, $4, true, $5, $6, now())`,
        [
          content.categoryIds[index],
          `${spec.name.toLowerCase()}-${suffix}`,
          spec.name,
          spec.hue,
          index,
          gamesCount,
        ],
      );
    }

    for (const [index, spec] of GAME_SPECS.entries()) {
      const game = content.games[index];
      const buildId = content.buildIds[index];
      if (game === undefined || buildId === undefined) {
        continue;
      }
      await client.query(
        `insert into games (id, game_key, slug, title, short_description, integration_method, game_type,
           status, primary_category_id, supported_devices, plays_count, updated_at)
         values ($1, $2, $3, $4, $5, 'ZIP_UPLOAD', 'HTML5', 'DRAFT', $6,
           array['DESKTOP', 'TABLET', 'PHONE'], $7, now())`,
        [
          game.id,
          `h${suffix}${String(index)}`,
          game.slug,
          game.title,
          `${game.title}: a game made for the homepage tests.`,
          content.categoryIds[spec.category],
          spec.plays,
        ],
      );
      await client.query(
        `insert into game_categories (game_id, category_id, updated_at) values ($1, $2, now())`,
        [game.id, content.categoryIds[spec.category]],
      );
      await client.query(
        `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
           detected_game_type, updated_at)
         values ($1, $2, 1, 'READY', 'games/unused/', 'index.html', 'HTML5', now())`,
        [buildId, game.id],
      );
      // A published game must have a ready build (games_published_is_playable_check), so publish last.
      await client.query(
        `update games set active_build_id = $1, status = 'PUBLISHED', published_at = now() where id = $2`,
        [buildId, game.id],
      );
    }

    const heroGame = content.games[0];
    if (heroGame !== undefined) {
      const variants = [
        {
          format: 'webp',
          width: 1280,
          height: 960,
          sizeBytes: 1,
          key: `media/tests/home-${suffix}/w1280.webp`,
        },
      ];
      await client.query(
        `insert into media_assets (id, kind, status, storage_prefix, original_file_name, mime_type, width,
           height, size_bytes, variants, checksum_sha256, updated_at)
         values ($1, 'IMAGE', 'READY', $2, 'hero.png', 'image/png', 1280, 960, 1, $3, $4, now())`,
        [
          content.mediaAssetId,
          `media/tests/home-${suffix}/`,
          JSON.stringify(variants),
          '0'.repeat(64),
        ],
      );
      await client.query(
        `insert into game_media (id, game_id, media_asset_id, role, updated_at)
         values ($1, $2, $3, 'THUMBNAIL', now())`,
        [uuidV7(), heroGame.id, content.mediaAssetId],
      );
    }
  });
}

/** Deletes the games, builds, media and categories `createHomeContent` made. */
export async function removeHomeContent(content: HomeContent): Promise<void> {
  const gameIds = content.games.map((game) => game.id);
  await withClient(async (client) => {
    await client.query(`delete from homepage_section_games where game_id = any($1::uuid[])`, [
      gameIds,
    ]);
    await client.query(`delete from game_media where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from media_assets where id = $1`, [content.mediaAssetId]);
    await client.query(
      `update games set active_build_id = null, status = 'DRAFT' where id = any($1::uuid[])`,
      [gameIds],
    );
    await client.query(`delete from game_builds where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from game_categories where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from games where id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from categories where id = any($1::uuid[])`, [content.categoryIds]);
  });
}

export type SectionSpec = {
  key: string;
  title: string;
  type: HomepageSectionType;
  settings?: Record<string, unknown>;
  isVisible?: boolean;
  /** A hand-picked list, for the types that take one (with `source: 'MANUAL'`). */
  gameIds?: string[];
};

type SavedSection = {
  id: string;
  key: string;
  title: string;
  type: string;
  settings: unknown;
  is_visible: boolean;
  sort_order: number;
};
type SavedSectionGame = { section_id: string; game_id: string; sort_order: number };

/** The homepage as it was before a test replaced it. */
export type SavedHomepage = { sections: SavedSection[]; games: SavedSectionGame[] };

/** Replaces every homepage section with these, in this order, and returns the old layout. */
export async function replaceHomepage(sections: readonly SectionSpec[]): Promise<SavedHomepage> {
  return withClient(async (client) => {
    await client.query('begin');
    try {
      const saved: SavedHomepage = {
        sections: (
          await client.query<SavedSection>(
            `select id, key, title, type, settings, is_visible, sort_order from homepage_sections`,
          )
        ).rows,
        games: (
          await client.query<SavedSectionGame>(
            `select section_id, game_id, sort_order from homepage_section_games`,
          )
        ).rows,
      };
      await client.query(`delete from homepage_sections`);
      for (const [index, section] of sections.entries()) {
        const id = uuidV7();
        await client.query(
          `insert into homepage_sections (id, key, title, type, settings, is_visible, sort_order, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, now())`,
          [
            id,
            section.key,
            section.title,
            section.type,
            JSON.stringify(HOMEPAGE_SECTION_SETTINGS[section.type].parse(section.settings ?? {})),
            section.isVisible ?? true,
            index,
          ],
        );
        for (const [position, gameId] of (section.gameIds ?? []).entries()) {
          await client.query(
            `insert into homepage_section_games (section_id, game_id, sort_order, updated_at)
             values ($1, $2, $3, now())`,
            [id, gameId, position],
          );
        }
      }
      await client.query('commit');
      return saved;
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
}

/** Moves the section with this key to a new place in the order (0 is the top). */
export async function moveSection(key: string, newIndex: number): Promise<void> {
  await withClient(async (client) => {
    const keys = (
      await client.query<{ key: string }>(`select key from homepage_sections order by sort_order`)
    ).rows.map((row) => row.key);
    const reordered = keys.filter((candidate) => candidate !== key);
    reordered.splice(newIndex, 0, key);
    for (const [index, sectionKey] of reordered.entries()) {
      await client.query(
        `update homepage_sections set sort_order = $1, updated_at = now() where key = $2`,
        [index, sectionKey],
      );
    }
  });
}

/** Puts back the layout `replaceHomepage` saved. */
export async function restoreHomepage(saved: SavedHomepage): Promise<void> {
  await withClient(async (client) => {
    await client.query('begin');
    try {
      await client.query(`delete from homepage_sections`);
      for (const section of saved.sections) {
        await client.query(
          `insert into homepage_sections (id, key, title, type, settings, is_visible, sort_order, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, now())`,
          [
            section.id,
            section.key,
            section.title,
            section.type,
            JSON.stringify(section.settings),
            section.is_visible,
            section.sort_order,
          ],
        );
      }
      for (const game of saved.games) {
        await client.query(
          `insert into homepage_section_games (section_id, game_id, sort_order, updated_at)
           values ($1, $2, $3, now())`,
          [game.section_id, game.game_id, game.sort_order],
        );
      }
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
}

/**
 * Makes the cached homepage stale everywhere, as the API's cache invalidator does after an admin save:
 * the API's Redis copies (the `homepage` and `categories` groups) and the website's `home` and
 * `categories` tags.
 */
export async function refreshHomepage(request: APIRequestContext): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    // The API's key prefix names its environment; the tests' API runs as development locally.
    for (const environment of ['dev', 'test']) {
      for (const group of ['homepage', 'categories']) {
        await redis.incr(`zappyo:${environment}:cache:version:${group}`);
      }
    }
  } finally {
    redis.disconnect();
  }

  const response = await request.post('/internal/revalidate', {
    data: { tags: ['home', 'categories'] },
    headers: { [REVALIDATE_SECRET_HEADER]: revalidateSecret() },
  });
  if (response.status() !== 200) {
    throw new Error(`Revalidation answered ${String(response.status())}.`);
  }
}
