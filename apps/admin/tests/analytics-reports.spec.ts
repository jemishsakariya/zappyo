/**
 * P7-AD-03, P7-AD-04 and P7-AD-05 in a real browser, against the real analytics report routes: daily summary
 * rows for a test game, its test category and a search term are written straight into the summary tables
 * (as the nightly rollup would), then the game's Analytics tab, the games report narrowed to the game, the
 * categories and search reports show them. The overview, load errors, devices and traffic sources read the
 * whole site, so they are checked to load without an error. axe passes on every report, and on every chart
 * drawn from the seeded numbers in both themes, drawn and as a table (P7-AD-11). The rows, the category and
 * the search term are removed after each test.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import pg from 'pg';

import { axeViolations, expect, setTheme, test, THEMES } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';
import { requiredEnv } from './support/test-env';

/** A UTC day `days` before today, `YYYY-MM-DD`: inside the reports' default 30 days. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const STAT_DATE = daysAgo(3);

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

type Seeded = { gameId: string; gameTitle: string; categoryName: string; query: string };

/** What the test wrote, removed after it. */
let made: { gameId: string | null; categoryId: string | null; query: string | null } = {
  gameId: null,
  categoryId: null,
  query: null,
};

test.afterEach(deleteTestGames);

test.afterEach(async () => {
  const { gameId, categoryId, query } = made;
  made = { gameId: null, categoryId: null, query: null };
  await withDatabase(async (client) => {
    if (gameId !== null) {
      await client.query('delete from game_daily_statistics where game_id = $1', [gameId]);
    }
    if (query !== null) {
      await client.query('delete from search_query_daily_statistics where normalized_query = $1', [
        query,
      ]);
    }
    if (categoryId !== null) {
      // The test game (now in the bin) keeps the category as its primary one: let it go first.
      await client.query(
        'update games set primary_category_id = null where primary_category_id = $1',
        [categoryId],
      );
      await client.query('delete from game_categories where category_id = $1', [categoryId]);
      await client.query('delete from category_daily_statistics where category_id = $1', [
        categoryId,
      ]);
      await client.query('delete from categories where id = $1', [categoryId]);
    }
  });
});

/**
 * A test game in a test category, with one day of numbers: 50 launch attempts, 45 loads (1.5 s each on
 * average), 5 failures (timeouts), 40 sessions of 90 s, 120 page views by 80 visitors, 7 favourites, 9
 * likes; 33 category views; and a search term searched 99,999 times, always without results.
 */
async function seedReports(page: Page): Promise<Seeded> {
  const tag = randomBytes(3).toString('hex');
  const categoryName = `Analytics category ${tag}`;
  const categoryId = await withDatabase(async (client) => {
    const category = await client.query<{ id: string }>(
      `insert into categories (id, slug, name, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`analytics-category-${tag}`, categoryName],
    );
    return category.rows[0]?.id ?? '';
  });
  made.categoryId = categoryId;
  const gameTitle = `Analytics Game ${tag}`;
  const game = await createTestGame(page, gameTitle, [categoryId]);
  made.gameId = game.id;
  const query = `zz analytics ${tag}`;
  made.query = query;

  await withDatabase(async (client) => {
    await client.query(
      `insert into game_daily_statistics (id, stat_date, game_id, device, country, traffic_source,
         page_views, unique_visitors, loaded_visitors, player_loads, launch_attempts, successful_loads,
         failed_loads, failed_loads_timeout, load_time_ms_sum, load_time_count, sessions,
         session_seconds_sum, favorites_added, likes)
       values (uuidv7(), $1, $2, 'MOBILE', 'GB', 'SEARCH_ENGINE', 120, 80, 40, 50, 50, 45, 5, 5, 67500,
         45, 40, 3600, 7, 9)`,
      [STAT_DATE, game.id],
    );
    await client.query(
      `insert into category_daily_statistics (id, stat_date, category_id, device, country,
         traffic_source, category_views, unique_visitors)
       values (uuidv7(), $1, $2, 'DESKTOP', 'GB', 'DIRECT', 33, 20)`,
      [STAT_DATE, categoryId],
    );
    await client.query(
      `insert into search_query_daily_statistics (id, stat_date, normalized_query, searches,
         zero_result_searches)
       values (uuidv7(), $1, $2, 99999, 99999)`,
      [STAT_DATE, query],
    );
  });
  return { gameId: game.id, gameTitle, categoryName, query };
}

/** The report has its data: its heading, nothing loading and no error. */
async function settled(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Try again/ })).toHaveCount(0);
}

test('the game Analytics tab and the games report show the game’s numbers', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  const seeded = await seedReports(page);

  await page.goto(`/games/${seeded.gameId}/analytics`);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const numbers = page.locator('dl').filter({ hasText: 'Launch attempts' }).first();
  await expect(numbers).toContainText('Launch attempts50');
  await expect(numbers).toContainText('Successful loads45');
  await expect(numbers).toContainText('Failed loads5');
  await expect(numbers).toContainText('Sessions40');
  expect(await axeViolations(page)).toEqual([]);

  // The tab's link opens the overview for this game; the games report is narrowed to it too.
  await page.goto(`/analytics/games?gameId=${seeded.gameId}`);
  await settled(page, 'Games');
  const table = page.getByRole('table', { name: 'Games' });
  const row = table
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: seeded.gameTitle }) });
  await expect(row).toContainText('50');
  await expect(row).toContainText('120');
  await expect(row).toContainText('80');
  await expect(table.getByRole('link')).toHaveCount(1);
  await expect(page.getByText(`Game: ${seeded.gameTitle}`)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  const filter = page.getByRole('button', { name: /Remove the game filter/ });
  await waitForHydration(filter);
  await filter.click();
  await expect(page).not.toHaveURL(/gameId=/);
});

test('the categories and search reports show the seeded category and search term', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['game-manager'] });
  const seeded = await seedReports(page);

  await page.goto('/analytics/categories');
  await settled(page, 'Categories');
  const category = page
    .getByRole('table', { name: 'Categories' })
    .getByRole('row')
    .filter({ hasText: seeded.categoryName });
  await expect(category).toContainText('33');
  await expect(category).toContainText('50');
  expect(await axeViolations(page)).toEqual([]);

  await page.goto('/analytics/search');
  await settled(page, 'Search');
  const terms = page.getByRole('rowheader', { name: seeded.query, exact: true });
  await expect(terms.first()).toBeVisible();
  await expect(terms.first().locator('xpath=..')).toContainText('99,999');
  expect(await axeViolations(page)).toEqual([]);
});

test('the overview, load errors, devices and traffic sources load for an Analytics Viewer', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['analytics-viewer'] });
  for (const [route, heading] of [
    ['/analytics', 'Analytics'],
    ['/analytics/errors', 'Load errors'],
    ['/analytics/devices', 'Devices'],
    ['/analytics/traffic-sources', 'Traffic sources'],
  ] as const) {
    await page.goto(route);
    await settled(page, heading);
    expect(await axeViolations(page), route).toEqual([]);
  }
  await page.goto('/analytics');
  await expect(page.getByText(/Visitors \(estimated\)/).first()).toBeVisible();
  // A preset goes to the URL and the overview reads it again.
  const period = page.getByRole('combobox', { name: 'Period' });
  await waitForHydration(period);
  await period.selectOption('7');
  await expect(page).toHaveURL(new RegExp(`from=${daysAgo(6)}&to=${daysAgo(0)}`));
  await settled(page, 'Analytics');
});

/** axe in each theme, once the colour change has finished. */
async function expectNoViolationsInBothThemes(page: Page, label: string): Promise<void> {
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    expect(await axeViolations(page), `${label} in the ${theme} theme`).toEqual([]);
  }
}

test('every chart drawn from the seeded numbers passes axe in both themes, drawn and as a table', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs({ roles: ['game-manager'] });
  const seeded = await seedReports(page);
  for (const [route, chart] of [
    [`/games/${seeded.gameId}/analytics`, 'Loads by day'],
    ['/analytics', 'Game loads by day'],
    ['/analytics/categories', 'Page views and launches by category'],
    ['/analytics/devices', 'Visits and launches by device'],
    ['/analytics/traffic-sources', 'Visits and launches by source'],
  ] as const) {
    await page.goto(route);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Try again/ })).toHaveCount(0);
    // The seeded numbers draw the chart: it offers its table instead of "No data for this period".
    const card = page.getByRole('region', { name: chart });
    const asTable = card.getByRole('button', { name: 'View as table' });
    await waitForHydration(asTable);
    await expectNoViolationsInBothThemes(page, `${route}, ${chart} drawn`);

    await asTable.click();
    await expect(card.getByRole('button', { name: 'View as chart' })).toBeVisible();
    await expectNoViolationsInBothThemes(page, `${route}, ${chart} as a table`);
  }
});
