/**
 * P8-BE-06: the main public and admin reads on the large catalogue (2,000 games, 60 days of summaries,
 * `seedLargeCatalogue`). Each read must send a fixed number of SQL statements, whatever the size of the
 * catalogue or of its answer (no query per row), and answer within a generous time limit, so a plan that
 * starts scanning or scoring the whole catalogue fails here before it reaches production
 * (kyp/backend/performance.md section 3). Redis is left out on purpose: every read goes to the database,
 * as it does when the cache is cold.
 */
import { seedHomepageSections } from '@zappyo/database/seed';
import {
  createQueryCountingClient,
  seedLargeCatalogueAt,
  type QueryCountingClient,
} from '@zappyo/database/testing';
import { SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { QueueInspector } from '#src/common/queues/queue-inspector.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

/** No job queues in this file: the dashboard's queue part answers at once instead of waiting for Redis. */
const EMPTY_QUEUES: QueueInspector = {
  counts: () => Promise.resolve([]),
  listJobs: () => Promise.resolve({ items: [], total: 0 }),
  close: () => Promise.resolve(),
};
const GAMES = 2_000;
const DAYS = 60;

let counting: QueryCountingClient;
let testApp: TestApp;
let admin: SignedInAdmin;
const sample = { game: '', gameId: '', category: '', tag: '', collection: '' };

/** The first day of the summaries and yesterday, as `YYYY-MM-DD`. */
function reportRange(): string {
  const day = 24 * 60 * 60 * 1_000;
  const iso = (time: number): string => new Date(time).toISOString().slice(0, 10);
  return `from=${iso(Date.now() - DAYS * day)}&to=${iso(Date.now() - day)}`;
}

beforeAll(async () => {
  await seedLargeCatalogueAt(database.url, { games: GAMES, days: DAYS });
  const picked = await database.client.$queryRaw<
    Array<{ slug: string; id: string; category: string; tag: string }>
  >`
    SELECT g.slug, g.id::text AS id, c.slug AS category, t.slug AS tag
    FROM games g
      JOIN categories c ON c.id = g.primary_category_id
      JOIN game_tags gt ON gt.game_id = g.id
      JOIN tags t ON t.id = gt.tag_id AND t.is_visible
    WHERE g.status = 'PUBLISHED' AND g.deleted_at IS NULL AND NOT g.is_disabled
      AND g.integration_method = 'ZIP_UPLOAD'
    ORDER BY g.popularity_score DESC, g.id
    LIMIT 1`;
  const collection = await database.client.collection.findFirst({ orderBy: { slug: 'asc' } });
  const row = picked[0];
  if (row === undefined || collection === null) {
    throw new Error('The large catalogue has no public game or no collection.');
  }
  Object.assign(sample, {
    game: row.slug,
    gameId: row.id,
    category: row.category,
    tag: row.tag,
    collection: collection.slug,
  });
  await seedHomepageSections(database.client);
  counting = createQueryCountingClient(database.url);
  testApp = await buildTestApp({ database: counting.client, queues: EMPTY_QUEUES });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
}, 120_000);

afterAll(async () => {
  await testApp.close();
  await counting.client.$disconnect();
});

interface Measured {
  statements: number;
  milliseconds: number;
}

/** Reads `url` once to warm up, then again, counting the statements and the time of the second read. */
async function measure(url: string, asAdmin = false): Promise<Measured> {
  const request = { method: 'GET' as const, url, ...(asAdmin ? { cookies: admin.cookies } : {}) };
  const warm = await testApp.app.inject(request);
  expect(warm.statusCode, warm.body).toBe(200);
  counting.reset();
  const started = performance.now();
  const response = await testApp.app.inject(request);
  const milliseconds = performance.now() - started;
  expect(response.statusCode, response.body).toBe(200);
  return { statements: counting.count(), milliseconds };
}

/**
 * The bounds: statements as counted on this catalogue (they do not grow with it), and a time limit well
 * above what the local machine takes (kyp/backend/performance.md section 3 has the measured numbers), so
 * only a real regression fails, not a busy CI runner.
 */
const PUBLIC_READS: Array<[string, () => string, number, number]> = [
  ['the homepage', () => '/v1/homepage', 18, 500],
  ['a page of popular games', () => '/v1/games?sort=popular&page=1&pageSize=24', 10, 300],
  ['a deep page of new games', () => '/v1/games?sort=new&page=40&pageSize=24', 10, 300],
  ['a page of top rated games', () => '/v1/games?sort=rated&page=1&pageSize=24', 10, 300],
  ['a category page', () => `/v1/games?category=${sample.category}&sort=popular`, 10, 300],
  ['a tag page', () => `/v1/games?tag=${sample.tag}&sort=new`, 10, 300],
  ['games for phones', () => '/v1/games?device=PHONE&sort=popular', 10, 300],
  ['a game page', () => `/v1/games/${sample.game}`, 23, 300],
  ['related games', () => `/v1/games/${sample.game}/related`, 22, 300],
  ['the play answer', () => `/v1/games/${sample.game}/play`, 14, 300],
  ['the category tree', () => '/v1/categories', 5, 300],
  ['the tag list', () => '/v1/tags', 5, 300],
  ['a collection', () => `/v1/collections/${sample.collection}`, 18, 300],
  ['a search', () => '/v1/search?q=puzzle&page=1&pageSize=24', 11, 300],
  ['search suggestions', () => '/v1/search/suggestions?q=pzzle', 12, 300],
  ['the sitemap index', () => '/v1/seo/sitemap', 16, 500],
  ['the games sitemap', () => '/v1/seo/sitemap/games', 5, 1_000],
];

const ADMIN_READS: Array<[string, () => string, number, number]> = [
  ['the admin game table', () => '/v1/admin/games?page=1&pageSize=25', 13, 500],
  [
    'the admin game table by plays',
    () => '/v1/admin/games?page=1&pageSize=25&sort=-playsCount',
    13,
    500,
  ],
  ['an admin search', () => '/v1/admin/games?page=1&pageSize=25&q=dragon', 13, 500],
  ['the dashboard', () => '/v1/admin/dashboard', 22, 1_000],
  ['the analytics overview', () => `/v1/admin/analytics/overview?${reportRange()}`, 8, 2_000],
  ['the games report', () => `/v1/admin/analytics/games?${reportRange()}`, 7, 2_000],
  [
    'one game report',
    () => `/v1/admin/analytics/games/${sample.gameId}?${reportRange()}`,
    8,
    2_000,
  ],
  ['the categories report', () => `/v1/admin/analytics/categories?${reportRange()}`, 7, 2_000],
  ['the search report', () => `/v1/admin/analytics/search-queries?${reportRange()}`, 9, 2_000],
];

describe('the large catalogue: public reads', () => {
  it.each(PUBLIC_READS)(
    '%s sends a fixed number of statements, in time',
    async (_name, url, statements, limit) => {
      const measured = await measure(url());
      expect(measured.statements, JSON.stringify(measured)).toBeLessThanOrEqual(statements);
      expect(measured.milliseconds, JSON.stringify(measured)).toBeLessThan(limit);
    },
  );
});

describe('the large catalogue: admin reads', () => {
  it.each(ADMIN_READS)(
    '%s sends a fixed number of statements, in time',
    async (_name, url, statements, limit) => {
      const measured = await measure(url(), true);
      expect(measured.statements, JSON.stringify(measured)).toBeLessThanOrEqual(statements);
      expect(measured.milliseconds, JSON.stringify(measured)).toBeLessThan(limit);
    },
  );
});
