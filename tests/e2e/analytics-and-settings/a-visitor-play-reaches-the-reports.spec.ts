/**
 * P7-PL-03: a visitor's play reaches the reports. A real build is published, a visitor opens its page on
 * the website in a real browser and plays it, then leaves the page (which ends the session). The website
 * really sends the events (its test server counts automated browsers, and the test API keeps them,
 * decision 0030 section 6). The worker's jobs then run as an operator runs them (BE-0034): the buffer is
 * flushed and today is rolled up. The game's Analytics tab then shows exactly that play for today, and the
 * dashboard's game activity counts it in today's launches.
 *
 * Other tests play games at the same time, so the dashboard's numbers for the whole site are compared with
 * what they were before the play (at least one more launch today), not with a fixed number; the game's own
 * numbers are exact.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  dashboardLaunchesToday,
  gameTotalsToday,
  runAnalyticsJobs,
  skipNearUtcMidnight,
  utcToday,
} from '../fixtures/analytics';
import { deleteTestGames } from '../fixtures/game-builds';
import { routeGameHostsToProxy, startGameHost, type ProxyContainer } from '../fixtures/game-host';
import { gamePath, openWebsite } from '../fixtures/public-site';
import { deleteTestCategories } from '../fixtures/publication';
import { gameFrame, pressPlay, publishRealBuild, WEB_TEST_ORIGIN } from '../fixtures/website';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The value of one number card (its `dt` label, its `dd` value) of the game’s Analytics tab. */
function statValue(page: Page, label: string) {
  return page
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) })
    .locator('dd > span')
    .first();
}

/** "17 Dec": how the dashboard's per-day table names a day. */
function shortDay(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(date));
}

test('a visitor’s play on the website shows in the game’s Analytics tab and on the dashboard', async ({
  page,
  context,
}) => {
  test.setTimeout(420_000);
  skipNearUtcMidnight(20);
  const game = await publishRealBuild(page, 'example-canvas-sdk.zip');
  const launchesBefore = await dashboardLaunchesToday(page);

  // The visitor plays the game until it is ready, then leaves for the homepage: the session ends there.
  const site = await openWebsite(context);
  await routeGameHostsToProxy(site, proxy);
  await site.goto(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
  await expect(site.getByRole('heading', { level: 1 })).toHaveText(game.title);
  await pressPlay(site, game);
  await expect(gameFrame(site)).toBeVisible();
  await expect(site.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
    { timeout: 30_000 },
  );
  await site.goto(WEB_TEST_ORIGIN);
  await expect(site.getByRole('banner')).toBeVisible();

  // The jobs run until the whole play has arrived (the last batch leaves as the page goes).
  await expect(async () => {
    await runAnalyticsJobs(['flush-event-buffer', 'rollup-daily-statistics']);
    const totals = await gameTotalsToday(page, game.id);
    expect(totals).toMatchObject({
      playerLoads: 1,
      launchAttempts: 1,
      successfulLoads: 1,
      successfulLoadsSdkReady: 1,
      failedLoads: 0,
      sessions: 1,
    });
  }).toPass({ timeout: 120_000, intervals: [2_000, 5_000] });

  // The game's Analytics tab, for today.
  const today = utcToday();
  await page.goto(`/games/${game.id}/analytics?from=${today}&to=${today}`);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(statValue(page, 'Launch attempts')).toHaveText('1');
  await expect(statValue(page, 'Successful loads')).toHaveText('1 (100.0%)');
  await expect(statValue(page, 'Failed loads')).toHaveText('0 (0.0%)');
  await expect(statValue(page, 'Sessions')).toHaveText('1');

  // The dashboard: today's launches went up by this play at least (other tests play at the same time).
  expect(await dashboardLaunchesToday(page)).toBeGreaterThanOrEqual(launchesBefore + 1);
  await page.goto('/');
  const activity = page.getByRole('table', { name: 'Launches and estimated visitors per day' });
  const todayRow = activity
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: shortDay(today), exact: true }) });
  await expect(todayRow).toHaveCount(1);
  const shown = Number((await todayRow.getByRole('cell').first().innerText()).replace(/\D/g, ''));
  expect(shown).toBeGreaterThanOrEqual(launchesBefore + 1);
});
