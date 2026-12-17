/**
 * The large catalogue (P8-BE-06): several thousand games with their categories, tags, builds, pictures,
 * collections and a year of analytics summaries, all made by PostgreSQL itself (`INSERT … SELECT` over
 * `generate_series`), so 5,000 games and a year of numbers take seconds, not minutes.
 *
 * Our own generated data only: titles are built from word lists, every picture of the catalogue points at
 * one small shared set of media keys (`largeCataloguePictureKey`), and no file is written to storage
 * here. It is for query plans, load tests and the admin panel's large-catalogue check, never for
 * production: `pnpm db:seed:large` writes it into a scratch database only
 * (kyp/backend/performance.md section 2).
 *
 * The numbers are random but repeatable: `setseed` fixes PostgreSQL's `random()` for the session.
 */
import pg from 'pg';

/** How much to make. The defaults are the catalogue the P8-BE-06 measurements were taken on. */
export interface LargeCatalogueOptions {
  /** Games in all states; about 86% end up public. */
  games: number;
  /** Days of analytics summaries, ending yesterday. */
  days: number;
  /** `random()`'s seed, between -1 and 1. */
  seed?: number;
}

/** What one run made, table by table. */
export type LargeCatalogueReport = Record<string, number>;

export const DEFAULT_LARGE_CATALOGUE: LargeCatalogueOptions = { games: 5_000, days: 365 };

/**
 * The shared picture keys, by hue: every icon and thumbnail of the catalogue reads one of these. Only
 * `pnpm db:seed:large --pictures` uploads files under them; without it the admin panel and the website show
 * missing images, which changes nothing about the queries.
 */
export const LARGE_CATALOGUE_PICTURE_HUES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
export function largeCataloguePictureKey(hue: number, width: 128 | 512): string {
  return `media/2026/01/large-catalogue/hue-${String(hue)}-w${String(width)}.webp`;
}

const TOP_CATEGORIES = [
  'Action',
  'Puzzle',
  'Racing',
  'Sports',
  'Strategy',
  'Adventure',
  'Arcade',
  'Shooting',
  'Simulation',
  'Board',
  'Casual',
  'Multiplayer',
];
const SUB_CATEGORY_WORDS = ['Classics', 'Challenges', 'Mania'];

const TITLE_ADJECTIVES = [
  'Turbo',
  'Pixel',
  'Super',
  'Mega',
  'Tiny',
  'Crazy',
  'Brave',
  'Silent',
  'Golden',
  'Frozen',
  'Lucky',
  'Rapid',
  'Cosmic',
  'Wild',
  'Hidden',
  'Neon',
  'Royal',
  'Shadow',
  'Sunny',
  'Stormy',
  'Ancient',
  'Electric',
  'Happy',
  'Angry',
  'Sneaky',
  'Mighty',
  'Clever',
  'Bouncy',
  'Spooky',
  'Epic',
  'Little',
  'Giant',
  'Magic',
  'Robot',
  'Jungle',
  'Ocean',
  'Desert',
  'Arctic',
  'Candy',
  'Crystal',
  'Iron',
  'Paper',
  'Rocket',
  'Dragon',
  'Ninja',
  'Pirate',
  'Zombie',
  'Space',
  'Mystic',
  'Retro',
];
const TITLE_NOUNS = [
  'Puzzle',
  'Racer',
  'Soccer',
  'Kitchen',
  'Castle',
  'Tower',
  'Runner',
  'Jumper',
  'Shooter',
  'Builder',
  'Farm',
  'City',
  'Island',
  'Quest',
  'Legend',
  'Battle',
  'Arena',
  'Escape',
  'Maze',
  'Blocks',
  'Bubbles',
  'Cards',
  'Chess',
  'Solitaire',
  'Golf',
  'Basketball',
  'Tennis',
  'Drift',
  'Trucks',
  'Bikes',
  'Planes',
  'Tanks',
  'Heroes',
  'Monsters',
  'Knights',
  'Wizards',
  'Cats',
  'Dogs',
  'Birds',
  'Fish',
  'Gems',
  'Fruits',
  'Cakes',
  'Words',
  'Numbers',
  'Colors',
  'Shapes',
  'Stars',
  'Planets',
  'Galaxy',
];
const TITLE_ENDINGS = [
  'Adventure',
  'Deluxe',
  'Online',
  'Rush',
  'Saga',
  'Mania',
  'World',
  'Party',
  'Challenge',
  'Master',
  'Story',
  'Frenzy',
  'Blast',
  'Dash',
  'Clash',
  'Craft',
  'Legends',
  'Tycoon',
  'Simulator',
  'Remix',
];
const TAG_WORDS = [
  'One',
  'Two',
  'Retro',
  'Cute',
  'Hard',
  'Easy',
  'Fast',
  'Slow',
  'Funny',
  'Dark',
  'Pixel',
  'Cartoon',
  'Physics',
  'Logic',
  'Memory',
  'Music',
  'Driving',
  'Flying',
  'Building',
  'Cooking',
  'Fishing',
  'Fighting',
  'Jumping',
  'Matching',
  'Merging',
  'Idle',
  'Clicker',
  'Tycoon',
  'Horror',
  'Fantasy',
  'Medieval',
  'Future',
  'Animal',
  'Kids',
  'Girls',
  'Boys',
  'Family',
  'Classic',
  'Mobile',
  'Keyboard',
];
const TAG_ENDINGS = [
  'Player',
  'Games',
  'Fun',
  'Style',
  'Mode',
  'World',
  'Skills',
  'Time',
  'Pack',
  'Club',
];
const SEARCH_WORDS = [...TITLE_NOUNS, ...TITLE_ADJECTIVES.slice(0, 30)].map((word) =>
  word.toLowerCase(),
);

/** A text array literal for SQL parameters. */
function textArray(values: readonly string[]): string[] {
  return [...values];
}

async function count(client: pg.ClientBase, table: string): Promise<number> {
  const result = await client.query<{ total: string }>(`SELECT count(*) AS total FROM ${table}`);
  return Number(result.rows[0]?.total ?? 0);
}

async function insertCategories(client: pg.ClientBase): Promise<void> {
  await client.query(
    `INSERT INTO categories (id, slug, name, description_html, color_hue, is_visible, is_featured,
       sort_order, updated_at)
     SELECT uuidv7(), lower(name), name, '<p>Every ' || lower(name) || ' game on the site.</p>',
       ((n - 1) * 30) % 360, true, n <= 8, n - 1, now()
     FROM unnest($1::text[]) WITH ORDINALITY AS top(name, n)`,
    [textArray(TOP_CATEGORIES)],
  );
  await client.query(
    `INSERT INTO categories (id, slug, name, parent_id, description_html, color_hue, is_visible,
       sort_order, updated_at)
     SELECT uuidv7(), lower(parent.name || '-' || word), parent.name || ' ' || word, parent.id,
       '<p>' || parent.name || ' ' || lower(word) || '.</p>', parent.color_hue, n <> 3, n - 1, now()
     FROM categories parent CROSS JOIN unnest($1::text[]) WITH ORDINALITY AS sub(word, n)
     WHERE parent.parent_id IS NULL`,
    [textArray(SUB_CATEGORY_WORDS)],
  );
  // A third level under each "… Classics" category.
  await client.query(
    `INSERT INTO categories (id, slug, name, parent_id, color_hue, is_visible, updated_at)
     SELECT uuidv7(), child.slug || '-extra', child.name || ' Extra', child.id, child.color_hue, true, now()
     FROM categories child
     WHERE child.parent_id IS NOT NULL AND child.slug LIKE '%-classics'`,
  );
}

async function insertTags(client: pg.ClientBase): Promise<void> {
  await client.query(
    `INSERT INTO tags (id, slug, name, is_visible, updated_at)
     SELECT uuidv7(), lower(first || '-' || second), first || ' ' || second, (a * 10 + b) % 37 <> 0, now()
     FROM unnest($1::text[]) WITH ORDINALITY AS f(first, a)
       CROSS JOIN unnest($2::text[]) WITH ORDINALITY AS s(second, b)`,
    [textArray(TAG_WORDS), textArray(TAG_ENDINGS)],
  );
}

/**
 * The games: 86% public, the rest spread over every other state, the bin and the emergency switch. Plays
 * follow a steep curve (a few games get most of them), like a real catalogue.
 */
async function insertGames(client: pg.ClientBase, games: number): Promise<void> {
  await client.query(
    `WITH rolls AS (
       SELECT i, random() AS state_roll, random() AS plays_roll, random() AS age_roll,
         random() AS method_roll, random() AS score_roll
       FROM generate_series(1, $1::int) AS i
     ), named AS (
       SELECT rolls.*,
         $2::text[] AS adjectives, $3::text[] AS nouns, $4::text[] AS endings,
         CASE
           WHEN state_roll < 0.86 THEN 'PUBLISHED'
           WHEN state_roll < 0.91 THEN 'DRAFT'
           WHEN state_roll < 0.93 THEN 'IN_REVIEW'
           WHEN state_roll < 0.95 THEN 'SCHEDULED'
           WHEN state_roll < 0.97 THEN 'HIDDEN'
           ELSE 'ARCHIVED'
         END AS state,
         CASE
           WHEN method_roll < 0.82 THEN 'ZIP_UPLOAD'
           WHEN method_roll < 0.90 THEN 'FOLDER_UPLOAD'
           WHEN method_roll < 0.98 THEN 'EXTERNAL_URL'
           ELSE 'CUSTOM'
         END AS method,
         floor(2000000 * power(plays_roll, 8))::bigint AS plays
       FROM rolls
     )
     INSERT INTO games (id, game_key, slug, title, short_description, long_description_html,
       how_to_play_html, status, integration_method, game_type, external_url, external_check_status,
       developer_name, supported_devices, is_license_confirmed, license_info, is_featured, is_disabled,
       is_indexable, published_at, scheduled_publish_at, content_updated_at, plays_count, likes_count,
       dislikes_count, favorites_count, popularity_score, trending_score, created_at, updated_at, deleted_at)
     SELECT uuidv7(), 'lc' || lpad(i::text, 6, '0'),
       -- The title in lower case with dashes, as the admin panel makes a slug.
       regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g'), title,
       'Play ' || title || ' in your browser: ' || lower(noun) || ' fun for everyone.',
       '<p>' || repeat(title || ' is a ' || lower(adjective) || ' ' || lower(noun)
         || ' game with many levels to beat and secrets to find. ', 6) || '</p>',
       '<p>Use the arrow keys to move and the space bar to jump.</p>',
       -- An uploaded game is published once its build exists (insertBuilds): a published game must
       -- have something to play (games_published_is_playable_check).
       CASE WHEN state = 'PUBLISHED' AND method <> 'EXTERNAL_URL' THEN 'DRAFT' ELSE state END::game_status,
       method::integration_method,
       CASE method
         WHEN 'EXTERNAL_URL' THEN 'EXTERNAL_IFRAME'
         WHEN 'CUSTOM' THEN 'CUSTOM'
         ELSE (ARRAY['HTML5', 'PHASER', 'UNITY_WEBGL', 'GODOT', 'CONSTRUCT', 'PLAYCANVAS',
           'THREEJS'])[1 + i % 7]
       END::game_type,
       CASE WHEN method = 'EXTERNAL_URL' THEN 'https://games.example.com/play/' || i END,
       CASE WHEN method = 'EXTERNAL_URL' THEN 'VALID'::external_check_status END,
       'Studio ' || (1 + i % 300),
       CASE i % 10
         WHEN 0 THEN ARRAY['DESKTOP']
         WHEN 1 THEN ARRAY['DESKTOP', 'TABLET']
         ELSE ARRAY['DESKTOP', 'TABLET', 'PHONE']
       END,
       true, 'Made for the large test catalogue.',
       i % 97 = 0, i % 211 = 0, i % 53 <> 0,
       CASE WHEN state IN ('PUBLISHED', 'HIDDEN', 'ARCHIVED')
         THEN now() - (age_roll * interval '730 days') END,
       CASE WHEN state = 'SCHEDULED' THEN now() + (age_roll * interval '30 days') END,
       now() - (age_roll * interval '365 days'),
       plays, plays / 40, plays / 400, plays / 100,
       plays * (0.5 + score_roll), plays * score_roll * age_roll,
       now() - (age_roll * interval '760 days'), now(),
       CASE WHEN i % 61 = 0 THEN now() - interval '3 days' END
     FROM (
       SELECT named.*,
         adjectives[1 + i % 50] AS adjective, nouns[1 + (i / 50) % 50] AS noun,
         adjectives[1 + i % 50] || ' ' || nouns[1 + (i / 50) % 50] || ' ' || endings[1 + (i / 2500) % 20]
           || CASE WHEN i > 50000 THEN ' ' || (i / 50000 + 1)::text ELSE '' END AS title
       FROM named
     ) AS titled`,
    [games, textArray(TITLE_ADJECTIVES), textArray(TITLE_NOUNS), textArray(TITLE_ENDINGS)],
  );
}

/** One ready, active build per uploaded game; a fifth of them also have one or two older builds. */
async function insertBuilds(client: pg.ClientBase): Promise<void> {
  // The ids are made first, in a CTE, because the storage prefix holds the build's own id.
  await client.query(
    `WITH planned AS (
       SELECT uuidv7() AS id, g.id AS game_id, g.game_key, g.game_type, g.created_at, version, versions
       FROM games g
         CROSS JOIN LATERAL (SELECT CASE WHEN abs(hashtext(g.game_key)) % 5 = 0
           THEN 2 + abs(hashtext(g.slug)) % 2 ELSE 1 END AS versions) AS counted
         CROSS JOIN LATERAL generate_series(1, counted.versions) AS version
       WHERE g.integration_method IN ('ZIP_UPLOAD', 'FOLDER_UPLOAD', 'CUSTOM')
     )
     INSERT INTO game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
       detected_game_type, file_count, total_size_bytes, processed_at, activated_at, files_deleted_at,
       created_at, updated_at)
     SELECT id, game_id, version, 'READY', 'games/' || game_key || '/builds/' || id || '/',
       'index.html', game_type, 12 + version, 4000000 + version * 1000, created_at, created_at,
       CASE WHEN version < versions THEN now() - interval '10 days' END,
       created_at + version * interval '1 day', now()
     FROM planned`,
  );
  await client.query(
    `UPDATE games g SET active_build_id = b.id,
       status = CASE WHEN g.status = 'DRAFT' AND g.published_at IS NOT NULL THEN 'PUBLISHED' ELSE g.status END
     FROM game_builds b
     WHERE b.game_id = g.id AND b.files_deleted_at IS NULL`,
  );
  await client.query(
    `INSERT INTO game_runtime_configs (id, game_id, aspect_ratio, is_desktop_only, updated_at)
     SELECT uuidv7(), g.id, CASE WHEN g.game_key LIKE '%3' THEN '4:3' ELSE '16:9' END,
       g.supported_devices = ARRAY['DESKTOP'], now()
     FROM games g
     WHERE g.game_key NOT LIKE '%7'`,
  );
}

/** An icon and a thumbnail for every game, both READY, pointing at the shared picture keys. */
async function insertPictures(client: pg.ClientBase): Promise<void> {
  // The ids are made first, in a CTE, so the game's link can name the picture it just made.
  await client.query(
    `WITH planned AS (
       SELECT uuidv7() AS id, g.id AS game_id, g.slug, g.title, g.created_at, role,
         ((abs(hashtext(g.game_key)) % 8) * 45)::text AS hue
       FROM games g CROSS JOIN unnest(ARRAY['ICON', 'THUMBNAIL']) AS role
     ), made AS (
       INSERT INTO media_assets (id, kind, status, storage_prefix, original_file_name, mime_type, width,
         height, size_bytes, variants, alt_text, title, checksum_sha256, created_at, updated_at)
       SELECT id, 'IMAGE', 'READY', 'media/' || to_char(created_at, 'YYYY/MM') || '/' || id || '/',
         slug || '-' || lower(role) || '.png', 'image/png', 512, 512, 20000,
         jsonb_build_array(
           jsonb_build_object('format', 'webp', 'width', 128, 'height', 128, 'sizeBytes', 3000,
             'key', 'media/2026/01/large-catalogue/hue-' || hue || '-w128.webp'),
           jsonb_build_object('format', 'webp', 'width', 512, 'height', 512, 'sizeBytes', 12000,
             'key', 'media/2026/01/large-catalogue/hue-' || hue || '-w512.webp')),
         title || CASE role WHEN 'ICON' THEN ' icon' ELSE ' artwork' END, title,
         md5(id::text), created_at, now()
       FROM planned
     )
     INSERT INTO game_media (id, game_id, media_asset_id, role, updated_at)
     SELECT uuidv7(), game_id, id, role::game_media_role, now() FROM planned`,
  );
}

/** Each game's primary category plus up to two more, and two to six tags. */
async function insertLinks(client: pg.ClientBase): Promise<void> {
  await client.query(
    `WITH ranked AS (
       SELECT id, row_number() OVER (ORDER BY slug) AS n, count(*) OVER () AS total
       FROM categories WHERE is_visible
     )
     UPDATE games g SET primary_category_id = ranked.id
     FROM ranked
     WHERE ranked.n = 1 + abs(hashtext(g.game_key)) % ranked.total`,
  );
  await client.query(
    `WITH ranked AS (
       SELECT id, row_number() OVER (ORDER BY slug) AS n, count(*) OVER () AS total FROM categories
     )
     INSERT INTO game_categories (game_id, category_id, updated_at)
     SELECT DISTINCT g.id, ranked.id, now()
     FROM games g
       CROSS JOIN generate_series(0, abs(hashtext(g.slug)) % 3) AS extra
       JOIN ranked ON ranked.n = 1 + (abs(hashtext(g.game_key)) + extra * 7) % ranked.total
     UNION
     SELECT g.id, g.primary_category_id, now() FROM games g WHERE g.primary_category_id IS NOT NULL`,
  );
  await client.query(
    `WITH ranked AS (
       SELECT id, row_number() OVER (ORDER BY slug) AS n, count(*) OVER () AS total FROM tags
     )
     INSERT INTO game_tags (game_id, tag_id, updated_at)
     SELECT DISTINCT g.id, ranked.id, now()
     FROM games g
       CROSS JOIN generate_series(0, 1 + abs(hashtext(g.title)) % 5) AS pick
       JOIN ranked ON ranked.n = 1 + (abs(hashtext(g.game_key || pick::text))) % ranked.total`,
  );
}

/** The cached counts and the HOT and TOP badges, as the admin actions and `compute-trending` keep them. */
async function refreshCounts(client: pg.ClientBase): Promise<void> {
  const publicGame = `g.status = 'PUBLISHED' AND g.deleted_at IS NULL AND NOT g.is_disabled`;
  await client.query(
    `UPDATE categories c SET games_count = (SELECT count(*) FROM game_categories gc
       JOIN games g ON g.id = gc.game_id WHERE gc.category_id = c.id AND ${publicGame})`,
  );
  await client.query(
    `UPDATE tags t SET games_count = (SELECT count(*) FROM game_tags gt
       JOIN games g ON g.id = gt.game_id WHERE gt.tag_id = t.id AND ${publicGame})`,
  );
  await client.query(
    `UPDATE games SET has_hot_badge = id IN (SELECT id FROM games g WHERE ${publicGame}
       ORDER BY trending_score DESC LIMIT 20),
     has_top_badge = id IN (SELECT id FROM games g WHERE ${publicGame}
       ORDER BY popularity_score DESC LIMIT 20)`,
  );
}

/** Twenty published collections of 20 to 50 games each, with their pictures from the games. */
async function insertCollections(client: pg.ClientBase): Promise<void> {
  await client.query(
    `INSERT INTO collections (id, slug, title, description_html, status, published_at, updated_at)
     SELECT uuidv7(), 'best-' || lower(noun) || '-games', 'Best ' || noun || ' games',
       '<p>Our favourite ' || lower(noun) || ' games.</p>', 'PUBLISHED', now() - n * interval '9 days', now()
     FROM unnest($1::text[]) WITH ORDINALITY AS picked(noun, n)
     WHERE n <= 20`,
    [textArray(TITLE_NOUNS)],
  );
  await client.query(
    `INSERT INTO collection_games (collection_id, game_id, sort_order, updated_at)
     SELECT c.id, picked.id, (picked.n - 1)::int, now()
     FROM collections c
       CROSS JOIN LATERAL (
         SELECT g.id, row_number() OVER (ORDER BY g.popularity_score DESC) AS n
         FROM games g
         WHERE g.title ILIKE '%' || substr(c.title, 6, length(c.title) - 11) || '%'
           AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL
         LIMIT 20 + abs(hashtext(c.slug)) % 31
       ) AS picked`,
  );
}

/**
 * A year of daily summaries, as `rollup-daily-statistics` leaves them: each day, about one game in twelve
 * has numbers (the most played on one day in three), split over one to three device, source and country
 * rows; the whole site, each category and a hundred search texts get their rows too.
 */
async function insertDailyStatistics(client: pg.ClientBase, days: number): Promise<void> {
  const dimensions = `
    (ARRAY['DESKTOP', 'MOBILE', 'TABLET', 'UNKNOWN'])[1 + k % 4]::analytics_device AS device,
    (ARRAY['DIRECT', 'SEARCH_ENGINE', 'SOCIAL', 'REFERRAL', 'CAMPAIGN'])[1 + (k / 4) % 5]::traffic_source
      AS source,
    (ARRAY['US', 'GB', 'DE', 'FR', 'IN', 'BR', 'OTHER', 'UNKNOWN'])[1 + (k / 20) % 8] AS country`;
  await client.query(
    `WITH ranked AS (
       SELECT id, percent_rank() OVER (ORDER BY plays_count) AS rank FROM games
       WHERE status IN ('PUBLISHED', 'HIDDEN', 'ARCHIVED')
     ), active AS (
       SELECT ranked.id, day::date AS day, ranked.rank
       FROM ranked CROSS JOIN generate_series(current_date - $1::int, current_date - 1, interval '1 day') AS day
       WHERE random() < 0.02 + 0.3 * power(ranked.rank, 4)
     )
     INSERT INTO game_daily_statistics (id, stat_date, game_id, device, country, traffic_source,
       page_views, unique_visitors, loaded_visitors, player_loads, launch_attempts, successful_loads,
       successful_loads_sdk_ready, failed_loads, failed_loads_timeout, load_time_ms_sum, load_time_count,
       sessions, session_seconds_sum, game_starts, game_overs, favorites_added, likes, dislikes)
     SELECT uuidv7(), active.day, active.id, device, country, source,
       views, views * 4 / 5, views * 3 / 5, views * 3 / 4, views * 7 / 10, views * 3 / 5, views / 3,
       views / 10, views / 20, (views * 3 / 5) * 2400, views * 3 / 5, views / 2, views * 90, views / 2,
       views / 3, views / 50, views / 30, views / 300
     FROM active
       CROSS JOIN LATERAL generate_series(0, (active.rank * 2.99)::int) AS k
       CROSS JOIN LATERAL (SELECT ${dimensions},
         (1 + floor(random() * 50 * (1 + 40 * power(active.rank, 6))))::int AS views) AS numbers`,
    [days],
  );
  await client.query(
    `INSERT INTO site_daily_statistics (id, stat_date, device, country, traffic_source, page_views,
       unique_visitors, searches, zero_result_searches, game_launches)
     SELECT uuidv7(), day::date, device, country, source, views, views / 2, views / 10, views / 100, views / 3
     FROM generate_series(current_date - $1::int, current_date - 1, interval '1 day') AS day
       CROSS JOIN generate_series(0, 159) AS k
       CROSS JOIN LATERAL (SELECT ${dimensions}, (100 + floor(random() * 5000))::int AS views) AS numbers`,
    [days],
  );
  await client.query(
    `INSERT INTO category_daily_statistics (id, stat_date, category_id, device, country, traffic_source,
       category_views, unique_visitors)
     SELECT uuidv7(), day::date, c.id, device, country, source, views, views * 2 / 3
     FROM categories c
       CROSS JOIN generate_series(current_date - $1::int, current_date - 1, interval '1 day') AS day
       CROSS JOIN generate_series(0, 2) AS k
       CROSS JOIN LATERAL (SELECT ${dimensions}, (1 + floor(random() * 400))::int AS views) AS numbers
     WHERE c.is_visible AND random() < 0.6`,
    [days],
  );
  await client.query(
    `INSERT INTO search_query_daily_statistics (id, stat_date, normalized_query, searches,
       zero_result_searches)
     SELECT uuidv7(), day::date, query, searches, CASE WHEN n % 9 = 0 THEN searches ELSE 0 END
     FROM (
       SELECT day, n, (1 + floor(random() * 200))::int AS searches,
         $2::text[] AS words FROM generate_series(current_date - $1::int, current_date - 1, interval '1 day') AS day
         CROSS JOIN generate_series(0, 99) AS n
     ) AS rolled
       CROSS JOIN LATERAL (SELECT words[1 + n % array_length(words, 1)]
         || CASE WHEN n >= array_length(words, 1) THEN ' ' || words[1 + (n * 7) % array_length(words, 1)]
            ELSE '' END AS query) AS texts`,
    [days, textArray(SEARCH_WORDS)],
  );
  await client.query(
    `INSERT INTO analytics_rollup_days (stat_date, rolled_up_at, finalized_at, events_read, updated_at)
     SELECT day::date, day + interval '1 day 2 hours', day + interval '2 days 3 hours', 0, now()
     FROM generate_series(current_date - $1::int, current_date - 1, interval '1 day') AS day`,
    [days],
  );
}

const COUNTED_TABLES = [
  'categories',
  'tags',
  'games',
  'game_builds',
  'game_runtime_configs',
  'media_assets',
  'game_media',
  'game_categories',
  'game_tags',
  'collections',
  'collection_games',
  'game_daily_statistics',
  'site_daily_statistics',
  'category_daily_statistics',
  'search_query_daily_statistics',
];

/**
 * Writes the large catalogue into an empty catalogue (it refuses a database that already has games, so it
 * can never mix with real data), then compacts the games table and refreshes the planner's statistics.
 * Call it outside a transaction (`VACUUM` cannot run in one). Returns the rows per table.
 */
export async function seedLargeCatalogue(
  client: pg.ClientBase,
  options: LargeCatalogueOptions,
  log: (line: string) => void = () => undefined,
): Promise<LargeCatalogueReport> {
  if (!Number.isInteger(options.games) || options.games < 1 || options.games > 200_000) {
    throw new Error('The large catalogue holds 1 to 200,000 games.');
  }
  if (!Number.isInteger(options.days) || options.days < 1 || options.days > 1_100) {
    throw new Error('The large catalogue holds 1 to 1,100 days of summaries.');
  }
  if ((await count(client, 'games')) > 0) {
    throw new Error('This database already has games: the large catalogue goes into an empty one.');
  }
  await client.query('SELECT setseed($1)', [options.seed ?? 0.42]);
  const steps: Array<[string, () => Promise<void>]> = [
    ['categories', () => insertCategories(client)],
    ['tags', () => insertTags(client)],
    ['games', () => insertGames(client, options.games)],
    ['builds', () => insertBuilds(client)],
    ['pictures', () => insertPictures(client)],
    ['categories and tags of each game', () => insertLinks(client)],
    ['counts and badges', () => refreshCounts(client)],
    ['collections', () => insertCollections(client)],
    ['daily summaries', () => insertDailyStatistics(client, options.days)],
  ];
  for (const [name, step] of steps) {
    const started = Date.now();
    await step();
    log(`  ${name}: ${String(Date.now() - started)} ms`);
  }
  // The steps above rewrite every game row a few times (links, builds, badges): compact the table as
  // autovacuum would on a live site, so plans and timings read a realistic table, then refresh statistics.
  await client.query('VACUUM (FULL, ANALYZE) games');
  await client.query('ANALYZE');
  const report: LargeCatalogueReport = {};
  for (const table of COUNTED_TABLES) {
    report[table] = await count(client, table);
  }
  return report;
}

/** `seedLargeCatalogue` on its own connection to `url`, for tests that hold only a database URL. */
export async function seedLargeCatalogueAt(
  url: string,
  options: LargeCatalogueOptions,
): Promise<LargeCatalogueReport> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await seedLargeCatalogue(client, options);
  } finally {
    await client.end();
  }
}
