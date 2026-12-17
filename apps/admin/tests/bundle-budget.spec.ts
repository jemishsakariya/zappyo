/**
 * P8-AD-07: the JavaScript each screen loads stays within its budget, and the two heavy libraries load
 * only where they are used. The size is measured as for the website (kyp/frontend/performance.md section
 * 11): the gzipped size of every `<script src>` in the page the server sends, from the production build the
 * tests run against. The budgets and the numbers they were set from are in kyp/adminpanel/testing.md
 * section 8. TipTap (ProseMirror) and Recharts come through `next/dynamic`, so they are fetched as extra
 * scripts after the page starts; a screen may fetch them only when it shows a rich-text editor or a chart.
 */
import { gzipSync } from 'node:zlib';

import type { APIRequestContext, Page } from '@playwright/test';
import pg from 'pg';

import { expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { PANEL_ROUTES, SIGN_IN_ROUTES } from './support/panel-routes';
import { requiredEnv } from './support/test-env';

const KIB = 1024;

/**
 * Budgets in gzipped KiB of the page's `<script src>`, by the first part of the address; the first match
 * wins. Each is the size measured on 2026-12-17 plus about 5%, so a real increase fails and has to be
 * looked at (kyp/adminpanel/testing.md section 8 has the measured sizes).
 */
const BUDGETS_KIB: ReadonlyArray<{ prefix: string; kib: number }> = [
  // Sign-in, reset: no shell, no tables.
  { prefix: '/login', kib: 390 },
  { prefix: '/forgot-password', kib: 390 },
  { prefix: '/reset-password', kib: 390 },
  // The submission review and the games list and editor bring the upload client, the build history and
  // the editor tabs' forms.
  { prefix: '/submissions', kib: 590 },
  { prefix: '/games', kib: 575 },
  // The content screens bring the content forms (the rich-text editor itself loads only when shown).
  { prefix: '/blog', kib: 520 },
  { prefix: '/categories', kib: 515 },
  { prefix: '/pages', kib: 510 },
  { prefix: '/collections', kib: 505 },
];
/** Every other screen: the shell, the data table and the screen's own code. */
const DEFAULT_BUDGET_KIB = 500;

function budgetOf(path: string): number {
  return BUDGETS_KIB.find(({ prefix }) => path.startsWith(prefix))?.kib ?? DEFAULT_BUDGET_KIB;
}

/** A path as a pattern: each id becomes `*`. */
function patternOf(path: string): string {
  return path
    .split('/')
    .map((segment) => (/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(segment) ? '*' : segment))
    .join('/');
}

/** The screens that show a rich-text editor, and so may fetch TipTap (ProseMirror). */
const RICH_TEXT_SCREENS = new Set([
  '/games/*/basic',
  '/games/*/content',
  '/pages/new',
  '/pages/*',
  '/blog/posts/new',
  '/blog/posts/*',
  '/categories/new',
  '/categories/*',
  '/collections/new',
  '/collections/*',
  '/homepage',
]);

/** The screens that draw charts, and so may fetch Recharts. */
const CHART_SCREENS = new Set([
  '/analytics',
  '/analytics/games',
  '/analytics/errors',
  '/analytics/search',
  '/analytics/categories',
  '/analytics/devices',
  '/analytics/traffic-sources',
  '/games/*/analytics',
]);

/** What a script holds that names one of the two libraries. */
const LIBRARY_MARKERS = { tiptap: 'ProseMirror', recharts: 'recharts-' } as const;
type Library = keyof typeof LIBRARY_MARKERS;

/** The game editor's tabs, measured for one game of the catalogue. */
const GAME_TABS = [
  'basic',
  'media',
  'configuration',
  'content',
  'seo',
  'publication',
  'builds',
  'advertising',
  'analytics',
];

/** Gzipped sizes of the scripts already measured, by address (the same chunk serves many screens). */
const gzippedSizes = new Map<string, number>();

async function gzippedSize(request: APIRequestContext, url: string): Promise<number> {
  const known = gzippedSizes.get(url);
  if (known !== undefined) {
    return known;
  }
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  const size = gzipSync(await response.body()).length;
  gzippedSizes.set(url, size);
  return size;
}

/** The gzipped KiB of every `<script src>` in the HTML the server sends for `path`. */
async function initialScriptKib(request: APIRequestContext, path: string): Promise<number> {
  const html = await (await request.get(path)).text();
  const sources = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((match) => match[1] ?? '');
  let total = 0;
  for (const source of new Set(sources)) {
    total += await gzippedSize(request, new URL(source, 'http://localhost').pathname);
  }
  return total / KIB;
}

/** The screens measured: every route without an id, and a game's editor tabs when there is a game. */
async function screensToMeasure(page: Page): Promise<string[]> {
  const screens = [
    ...new Set(PANEL_ROUTES.map((row) => row.route).filter((route) => !route.includes(':'))),
    ...SIGN_IN_ROUTES,
  ].filter((route) => route !== '/internal/gallery');
  const games = await page.request.get('/api/v1/admin/games?page=1&pageSize=1');
  const body: unknown = await games.json();
  const list: unknown[] =
    typeof body === 'object' && body !== null && 'data' in body && Array.isArray(body.data)
      ? body.data
      : [];
  const [first] = list;
  if (
    typeof first === 'object' &&
    first !== null &&
    'id' in first &&
    typeof first.id === 'string'
  ) {
    const gameId = first.id;
    screens.push(...GAME_TABS.map((tab) => `/games/${gameId}/${tab}`));
  }
  return screens;
}

/** The libraries the scripts fetched by the current page hold, read from the page's own timing list. */
async function librariesLoaded(
  page: Page,
  libraries: Map<string, Library[]>,
): Promise<Set<Library>> {
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => entry.name.includes('/_next/static/') && entry.name.endsWith('.js'))
      .map((entry) => entry.name),
  );
  const found = new Set<Library>();
  for (const url of scripts) {
    let held = libraries.get(url);
    if (held === undefined) {
      const text = await (await page.request.get(url)).text();
      held = Object.entries(LIBRARY_MARKERS)
        .filter(([, marker]) => text.includes(marker))
        .map(([library]) => (library === 'tiptap' ? 'tiptap' : 'recharts'));
      libraries.set(url, held);
    }
    for (const library of held) {
      found.add(library);
    }
  }
  return found;
}

test('every screen’s JavaScript stays within its budget', async ({ page, signInAs }) => {
  test.setTimeout(120_000);
  await signInAs({ roles: ['super-admin'] });
  const overBudget: Record<string, string> = {};
  for (const path of await screensToMeasure(page)) {
    const kib = await initialScriptKib(page.request, path);
    if (kib > budgetOf(path)) {
      overBudget[path] = `${kib.toFixed(1)} KiB, budget ${String(budgetOf(path))} KiB`;
    }
  }
  expect(overBudget, 'screens over their JavaScript budget').toEqual({});
});

/** Runs SQL on the test database. */
async function withDatabase(work: (client: pg.Client) => Promise<void>): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

/** The game whose day of numbers the chart check wrote, removed after the test. */
let chartGameId: string | null = null;

test.afterEach(async () => {
  const gameId = chartGameId;
  chartGameId = null;
  if (gameId !== null) {
    await withDatabase(async (client) => {
      await client.query('delete from game_daily_statistics where game_id = $1', [gameId]);
    });
  }
});

test.afterEach(deleteTestGames);

/**
 * A test game with one day of numbers three days ago, so the game's content tab draws the rich-text
 * editor and the device report draws its chart even on an empty database (CI's has no demo data).
 */
async function seedChartGame(page: Page): Promise<void> {
  const game = await createTestGame(page, `Budget Game ${String(Date.now())}`, []);
  chartGameId = game.id;
  const statDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await withDatabase(async (client) => {
    await client.query(
      `insert into game_daily_statistics (id, stat_date, game_id, device, country, traffic_source,
         page_views, unique_visitors, loaded_visitors, player_loads, launch_attempts, successful_loads,
         failed_loads, failed_loads_timeout, load_time_ms_sum, load_time_count, sessions,
         session_seconds_sum, favorites_added, likes)
       values (uuidv7(), $1, $2, 'MOBILE', 'GB', 'DIRECT', 12, 8, 4, 5, 5, 5, 0, 0, 7500, 5, 4, 360, 0, 0)`,
      [statDate, game.id],
    );
  });
}

test('TipTap loads only on screens with a rich-text editor, Recharts only on screens with charts', async ({
  page,
  signInAs,
}) => {
  test.setTimeout(300_000);
  await signInAs({ roles: ['super-admin'] });
  await seedChartGame(page);
  const libraries = new Map<string, Library[]>();
  const misplaced: string[] = [];
  const seen = new Map<Library, string[]>([
    ['tiptap', []],
    ['recharts', []],
  ]);
  for (const path of await screensToMeasure(page)) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    await expect(page.locator('[aria-busy="true"]'), path).toHaveCount(0);
    const pattern = patternOf(path);
    for (const library of await librariesLoaded(page, libraries)) {
      seen.get(library)?.push(pattern);
      const allowed = library === 'tiptap' ? RICH_TEXT_SCREENS : CHART_SCREENS;
      if (!allowed.has(pattern)) {
        misplaced.push(`${library} on ${pattern}`);
      }
    }
  }
  expect(misplaced, 'a heavy library fetched by a screen that does not use it').toEqual([]);

  // And both really are measured: the editor and a chart fetch theirs once they are drawn.
  await page.goto(`/games/${chartGameId ?? ''}/content`);
  await expect(page.locator('.ProseMirror').first()).toBeVisible();
  expect(await librariesLoaded(page, libraries)).toContain('tiptap');
  await page.goto('/analytics/devices');
  await expect(page.locator('.recharts-wrapper, .recharts-surface').first()).toBeVisible();
  expect(await librariesLoaded(page, libraries)).toContain('recharts');
});
