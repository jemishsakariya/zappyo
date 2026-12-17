/**
 * Writes the demo catalogue (`demo-catalog.ts`) the way the admin panel would leave it (P3-PL-03): visible,
 * featured categories, and published HTML5 games that really play (each build is a copy of our own
 * `canvas-plain` SDK example) with an icon and a thumbnail drawn by `demo-art.ts`. The pictures go through
 * the worker's real `process-image` job, so the website gets the same WebP and AVIF variants as an upload,
 * and the games are published only once their pictures are ready.
 *
 * It also turns the ads' test mode on and enables the six system ad placements (decision 0027 point 12), so
 * every page draws its ad slots filled by the test provider and Lighthouse measures real slots. And it
 * publishes one blog post (`DEMO_BLOG_POST`), so Lighthouse measures a blog post page too (P8-FE-01).
 *
 * Safe to run again: a category or a game whose slug is already there is left alone, and the ad settings
 * are changed only while none were ever saved, so admin edits are never undone. Development and test
 * databases only; the entry point refuses production.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { storageKeys, type Storage } from '@zappyo/storage';
import { SYSTEM_AD_PLACEMENT_KEYS } from '@zappyo/validation';
import type pg from 'pg';

import { drawDemoArt, type DemoArtRole } from './demo-art.js';
import { DEMO_BLOG_POST, DEMO_CATEGORIES, DEMO_GAMES, type DemoGame } from './demo-catalog.js';

/** Our own example game, played by every demo game. */
const EXAMPLE_GAME_FOLDER = path.resolve(
  import.meta.dirname,
  '../../../packages/game-sdk/examples/canvas-plain',
);

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const DAY_MS = 24 * 60 * 60 * 1_000;

/** What the seed needs from outside: the database, storage and the worker's queues. */
export interface DemoSeedServices {
  database: pg.ClientBase;
  storage: Pick<Storage, 'putObject'>;
  /** Queues `process-image` for a media asset. */
  queueImage: (mediaAssetId: string) => Promise<void>;
  /** Tells the API and the website that the catalogue changed (their caches). */
  refreshCaches: () => Promise<void>;
  /** How long to wait for the worker to make the pictures. */
  imageTimeoutMs: number;
  log: (line: string) => void;
  now?: Date;
}

export interface DemoSeedReport {
  categoriesCreated: string[];
  gamesCreated: string[];
  /** The system ad placements turned on with test mode; empty when the ad settings were already saved. */
  adPlacementsEnabled: string[];
  /** The demo blog post's slug when this run published it; empty when it was there already. */
  blogPostsCreated: string[];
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

/** Every file of the example game, by its path inside the build. */
function exampleGameFiles(): { relativePath: string; body: Buffer; contentType: string }[] {
  return readdirSync(EXAMPLE_GAME_FOLDER, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const fullPath = path.join(entry.parentPath, entry.name);
      const relativePath = path.relative(EXAMPLE_GAME_FOLDER, fullPath).split(path.sep).join('/');
      return {
        relativePath,
        body: readFileSync(fullPath),
        contentType: CONTENT_TYPES[path.extname(entry.name)] ?? 'application/octet-stream',
      };
    });
}

/** The ids of the categories by slug, making the ones that are missing. */
async function ensureCategories(
  database: pg.ClientBase,
  report: DemoSeedReport,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const existing = await database.query<{ id: string; slug: string }>(
    'select id, slug from categories where deleted_at is null and slug = any($1)',
    [DEMO_CATEGORIES.map((category) => category.slug)],
  );
  for (const row of existing.rows) {
    ids.set(row.slug, row.id);
  }
  for (const [index, category] of DEMO_CATEGORIES.entries()) {
    if (ids.has(category.slug)) {
      continue;
    }
    const id = uuidV7();
    await database.query(
      `insert into categories (id, slug, name, description_html, color_hue, is_visible, is_featured,
         sort_order, updated_at)
       values ($1, $2, $3, $4, $5, true, true, $6, now())`,
      [id, category.slug, category.name, `<p>${category.description}</p>`, category.hue, index],
    );
    ids.set(category.slug, id);
    report.categoriesCreated.push(category.slug);
  }
  return ids;
}

/** Stores the picture's original and makes its media asset, waiting for the worker. */
async function createPicture(
  services: DemoSeedServices,
  game: DemoGame,
  role: DemoArtRole,
  hue: number,
  seed: number,
): Promise<string> {
  const png = await drawDemoArt(role, hue, seed);
  const id = uuidV7();
  // The keys are made from the creation time, so it is set here rather than by the database.
  const createdAt = new Date();
  await services.database.query(
    `insert into media_assets (id, kind, status, storage_prefix, original_file_name, mime_type, size_bytes,
       alt_text, title, checksum_sha256, created_at, updated_at)
     values ($1, 'IMAGE', 'PROCESSING', $2, $3, 'image/png', $4, $5, $6, $7, $8, now())`,
    [
      id,
      storageKeys.mediaPrefix(id, createdAt),
      `${game.slug}-${role.toLowerCase()}.png`,
      png.length,
      `${game.title} ${role === 'ICON' ? 'icon' : 'artwork'}`,
      `${game.title} (demo)`,
      createHash('sha256').update(png).digest('hex'),
      createdAt,
    ],
  );
  await services.storage.putObject(
    'media',
    storageKeys.mediaVariant(id, createdAt, 'original', 'png'),
    png,
    { contentType: 'image/png' },
  );
  return id;
}

/**
 * Makes one game as a draft with its build, configuration and pictures, its rows in one transaction, so a
 * failure leaves none of them; returns its picture ids, to be queued once committed.
 */
async function createDraftGame(
  services: DemoSeedServices,
  game: DemoGame,
  position: number,
  categoryIds: Map<string, string>,
  files: ReturnType<typeof exampleGameFiles>,
): Promise<{ gameId: string; pictureIds: string[] }> {
  const { database, storage } = services;
  const gameId = uuidV7();
  const buildId = uuidV7();
  const categories = game.categorySlugs.map((slug) => categoryIds.get(slug));
  const primary = categories[0];
  if (primary === undefined || categories.includes(undefined)) {
    throw new Error(`A category of ${game.title} is missing.`);
  }
  const hue = DEMO_CATEGORIES.find((category) => category.slug === game.categorySlugs[0])?.hue ?? 0;

  for (const file of files) {
    await storage.putObject(
      'games',
      storageKeys.buildFile(game.gameKey, buildId, file.relativePath),
      file.body,
      { contentType: file.contentType },
    );
  }
  await database.query('begin');
  try {
    await insertGameRows(services, game, position, { gameId, buildId, primary }, categories, files);
    const pictureIds: string[] = [];
    for (const role of ['ICON', 'THUMBNAIL'] as const) {
      const pictureId = await createPicture(services, game, role, hue, position + 1);
      await database.query(
        `insert into game_media (id, game_id, media_asset_id, role, updated_at)
         values ($1, $2, $3, $4::game_media_role, now())`,
        [uuidV7(), gameId, pictureId, role],
      );
      pictureIds.push(pictureId);
    }
    await database.query('commit');
    return { gameId, pictureIds };
  } catch (error) {
    await database.query('rollback');
    throw error;
  }
}

/** The game's rows: the game as a draft, its categories, its ready build and its configuration. */
async function insertGameRows(
  { database }: DemoSeedServices,
  game: DemoGame,
  position: number,
  ids: { gameId: string; buildId: string; primary: string },
  categories: readonly (string | undefined)[],
  files: ReturnType<typeof exampleGameFiles>,
): Promise<void> {
  const { gameId, buildId, primary } = ids;
  await database.query(
    `insert into games (id, game_key, slug, title, short_description, long_description_html,
       integration_method, game_type, status, primary_category_id, supported_devices, developer_name,
       is_license_confirmed, license_info, sort_order, plays_count, likes_count, dislikes_count,
       popularity_score, trending_score, updated_at)
     values ($1, $2, $3, $4, $5, $6, 'ZIP_UPLOAD', 'HTML5', 'DRAFT', $7,
       array['DESKTOP', 'TABLET', 'PHONE'], 'Zappyo demo', true, 'Demo content made for Zappyo.', $8,
       $9::bigint, $10, $11, $9::double precision, $9::double precision, now())`,
    [
      gameId,
      game.gameKey,
      game.slug,
      game.title,
      game.shortDescription,
      `<p>${game.shortDescription} A demo game: every demo game plays the same small example.</p>`,
      primary,
      position,
      game.plays,
      game.likes,
      game.dislikes,
    ],
  );
  for (const categoryId of categories) {
    await database.query(
      'insert into game_categories (game_id, category_id, updated_at) values ($1, $2, now())',
      [gameId, categoryId],
    );
  }
  await database.query(
    `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
       detected_game_type, file_count, processed_at, activated_at, updated_at)
     values ($1, $2, 1, 'READY', $3, 'index.html', 'HTML5', $4, now(), now(), now())`,
    [buildId, gameId, storageKeys.buildPrefix(game.gameKey, buildId), files.length],
  );
  await database.query('update games set active_build_id = $1 where id = $2', [buildId, gameId]);
  await database.query(
    `insert into game_runtime_configs (id, game_id, aspect_ratio, updated_at)
     values ($1, $2, '4:3', now())`,
    [uuidV7(), gameId],
  );
}

/** Waits until the worker has made every picture; a picture it refused stops the seed. */
async function waitForPictures(services: DemoSeedServices, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  const deadline = Date.now() + services.imageTimeoutMs;
  for (;;) {
    const counts = await services.database.query<{ status: string; count: string }>(
      'select status, count(*) from media_assets where id = any($1) group by status',
      [ids],
    );
    const countOf = (status: string): number =>
      Number(counts.rows.find((row) => row.status === status)?.count ?? 0);
    if (countOf('FAILED') > 0) {
      throw new Error('The worker refused a demo picture. Its log says why.');
    }
    if (countOf('READY') === ids.length) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `The worker has made ${String(countOf('READY'))} of ${String(ids.length)} demo pictures. ` +
          'Is it running (pnpm dev)? Run the seed again once it is: what is done is kept.',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

/**
 * Turns test mode on and enables the system ad placements, only while no ads settings were ever saved:
 * after that the ad settings are the admin's. Stores just `testMode`; the other fields read as defaults.
 */
export async function ensureTestAds(
  database: pg.ClientBase,
  report: DemoSeedReport,
): Promise<void> {
  const saved = await database.query("select 1 from site_settings where group_key = 'ads'");
  if ((saved.rowCount ?? 0) > 0) {
    return;
  }
  await database.query(
    `insert into site_settings (id, group_key, value, updated_at) values ($1, 'ads', $2, now())`,
    [uuidV7(), JSON.stringify({ testMode: true })],
  );
  const enabled = await database.query<{ key: string }>(
    `update ad_placements set is_enabled = true, updated_at = now()
     where is_system and key = any($1) returning key`,
    [[...SYSTEM_AD_PLACEMENT_KEYS]],
  );
  report.adPlacementsEnabled.push(...enabled.rows.map((row) => row.key).sort());
}

/** The paragraphs as HTML; the text is ours and holds no markup, so it is escaped, not sanitised. */
function paragraphsHtml(paragraphs: readonly string[]): string {
  const escape = (text: string): string =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('');
}

/**
 * Publishes the demo blog post unless a post (live or deleted) already has its slug, so an admin's edit or
 * removal is never undone.
 */
export async function ensureDemoBlogPost(
  database: pg.ClientBase,
  report: DemoSeedReport,
  now: Date,
): Promise<void> {
  const post = DEMO_BLOG_POST;
  const existing = await database.query('select 1 from blog_posts where slug = $1', [post.slug]);
  if ((existing.rowCount ?? 0) > 0) {
    return;
  }
  const words = post.paragraphs.join(' ').split(/\s+/u).length;
  await database.query(
    `insert into blog_posts
       (id, slug, title, excerpt, content_html, reading_time_minutes, status, published_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, 'PUBLISHED', $7, now())`,
    [
      uuidV7(),
      post.slug,
      post.title,
      post.excerpt,
      paragraphsHtml(post.paragraphs),
      Math.max(1, Math.round(words / 200)),
      now,
    ],
  );
  report.blogPostsCreated.push(post.slug);
}

/** Writes whatever of the demo catalogue is missing. */
export async function seedDemo(services: DemoSeedServices): Promise<DemoSeedReport> {
  const report: DemoSeedReport = {
    categoriesCreated: [],
    gamesCreated: [],
    adPlacementsEnabled: [],
    blogPostsCreated: [],
  };
  const now = services.now ?? new Date();
  const { database } = services;
  const categoryIds = await ensureCategories(database, report);
  await ensureTestAds(database, report);
  await ensureDemoBlogPost(database, report, now);

  const existing = await database.query<{
    id: string;
    slug: string;
    game_key: string;
    status: string;
  }>(
    `select id, slug, game_key, status from games
     where deleted_at is null and (slug = any($1) or game_key = any($2))`,
    [DEMO_GAMES.map((game) => game.slug), DEMO_GAMES.map((game) => game.gameKey)],
  );
  const made: { game: DemoGame; gameId: string }[] = [];
  const pictureIds: string[] = [];
  // A demo game an earlier run left as a draft (the worker was not running) is finished now.
  for (const game of DEMO_GAMES) {
    const row = existing.rows.find(
      (candidate) => candidate.slug === game.slug && candidate.game_key === game.gameKey,
    );
    if (row?.status === 'DRAFT') {
      made.push({ game, gameId: row.id });
      const pictures = await database.query<{ media_asset_id: string }>(
        'select media_asset_id from game_media where game_id = $1',
        [row.id],
      );
      pictureIds.push(...pictures.rows.map((picture) => picture.media_asset_id));
    }
  }
  const taken = new Set(existing.rows.flatMap((row) => [row.slug, row.game_key]));
  const missing = DEMO_GAMES.map((game, position) => ({ game, position })).filter(
    ({ game }) => !taken.has(game.slug) && !taken.has(game.gameKey),
  );
  if (missing.length === 0 && made.length === 0) {
    services.log('Demo games: all there already; nothing changed.');
    if (report.adPlacementsEnabled.length > 0 || report.blogPostsCreated.length > 0) {
      await services.refreshCaches();
    }
    return report;
  }

  const files = exampleGameFiles();
  for (const { game, position } of missing) {
    const created = await createDraftGame(services, game, position, categoryIds, files);
    made.push({ game, gameId: created.gameId });
    pictureIds.push(...created.pictureIds);
    for (const pictureId of created.pictureIds) {
      await services.queueImage(pictureId);
    }
  }
  services.log(
    `Demo games: ${String(made.length)} to publish; waiting for the worker to draw their pictures.`,
  );
  await waitForPictures(services, pictureIds);

  for (const { game, gameId } of made) {
    await database.query(
      `update games set status = 'PUBLISHED', published_at = $2, content_updated_at = $2, updated_at = now()
       where id = $1`,
      [gameId, new Date(now.getTime() - game.publishedDaysAgo * DAY_MS)],
    );
    report.gamesCreated.push(game.slug);
  }
  await database.query(
    `update categories c set games_count = (
       select count(*) from game_categories gc join games g on g.id = gc.game_id
       where gc.category_id = c.id and g.status = 'PUBLISHED' and g.deleted_at is null
         and not g.is_disabled)
     where c.slug = any($1)`,
    [DEMO_CATEGORIES.map((category) => category.slug)],
  );
  await services.refreshCaches();
  return report;
}
