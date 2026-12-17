/**
 * P7-PL-03: the trending order follows activity. Two games are published in a new category; neither has
 * been played, so the category's Trending order is the API's tie order. Scripted visits for the game
 * listed second (more visitors than the trending minimum, each launching it, loading it and adding it to
 * favorites) are posted to the API's ingest route as the website's batches are. The worker's jobs then run
 * (BE-0034): the buffer is flushed, today is rolled up and `compute-trending` scores the games and refreshes
 * the cached lists. The category's Trending order on the website now puts that game first.
 *
 * `compute-trending` scores every public game from the stored summaries, as the test worker's own schedule
 * does twice an hour; no other end-to-end test reads a trending order or a badge.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  gameTotalsToday,
  minimumTrendingVisitors,
  runAnalyticsJobs,
  sendScriptedVisits,
  skipNearUtcMidnight,
} from '../fixtures/analytics';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
} from '../fixtures/public-site';
import { deleteTestCategories } from '../fixtures/publication';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The addresses of `paths` in the order the category's list shows them, without repeats. */
async function orderOf(site: Page, paths: readonly string[]): Promise<string[]> {
  const hrefs = await site
    .getByRole('main')
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return [...new Set(hrefs)].filter((href) => paths.includes(href));
}

test('scripted activity moves a game to the top of its category’s Trending order', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  skipNearUtcMidnight(15);
  const suffix = uniqueSuffix();
  const { category, games } = await publishedGamesInNewCategory(page, `Trending ${suffix}`, [
    `Trend One ${suffix}`,
    `Trend Two ${suffix}`,
  ]);
  const trendingPath = `/category/${category.slug}?sort=trending`;
  const paths = games.map(gamePath);

  const site = await openWebsite(context);
  let before: string[] = [];
  await expectOnWebsite(site, trendingPath, async () => {
    before = await orderOf(site, paths);
    expect(before).toHaveLength(2);
  });
  const [leader, follower] = before;
  if (leader === undefined || follower === undefined) {
    throw new Error('The category does not list both games.');
  }
  const boosted = games.find((game) => gamePath(game) === follower);
  if (boosted === undefined) {
    throw new Error('The second game is not one of the test’s.');
  }

  const visitors = (await minimumTrendingVisitors(page)) + 1;
  await sendScriptedVisits(boosted.id, visitors);
  // Flushed and rolled up until every visit is in today's summary, then scored.
  await expect(async () => {
    await runAnalyticsJobs(['flush-event-buffer', 'rollup-daily-statistics']);
    expect(await gameTotalsToday(page, boosted.id)).toMatchObject({
      estimatedVisitors: visitors,
      launchAttempts: visitors,
      favoritesAdded: visitors,
    });
  }).toPass({ timeout: 90_000, intervals: [2_000, 5_000] });
  await runAnalyticsJobs(['compute-trending']);

  await expectOnWebsite(site, trendingPath, async () => {
    expect(await orderOf(site, paths)).toEqual([follower, leader]);
  });
});
