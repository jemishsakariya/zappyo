/**
 * P3-AD-09: a collection made on the admin panel's Collections screens (P3-AD-04, P3-AD-05) has a public
 * page with its games in the order chosen, linked from the editor's "View on site" (P3-AD-08). Made a draft
 * again, its page is gone from the website.
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import {
  deleteTestSectionsAndCollections,
  expectOnWebsite,
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  trackTestCollection,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

test.afterEach(deleteTestSectionsAndCollections);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a published collection made in the admin panel has its own page on the website', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `Collected ${suffix}`, [
    `Collected One ${suffix}`,
    `Collected Two ${suffix}`,
  ]);
  const [first, second] = games;
  if (first === undefined || second === undefined) {
    throw new Error('Two games were made.');
  }
  const title = `Collection ${suffix}`;

  await page.goto('/collections/new');
  await waitForHydration(page.getByRole('button', { name: 'Create collection' }));
  await page.getByLabel(/^Title/).fill(title);
  await page.getByRole('radio', { name: /^Published/ }).check();
  await page.getByRole('button', { name: 'Create collection' }).click();
  await expect(page).toHaveURL(/\/collections\/[0-9a-f-]{36}$/);
  trackTestCollection(page, new URL(page.url()).pathname.split('/').pop() ?? '');
  await waitForHydration(page.getByRole('button', { name: 'Choose games…' }));
  await page.getByRole('button', { name: 'Choose games…' }).click();
  const picker = page.getByRole('dialog', { name: `Choose the games of ${title}` });
  await picker.getByLabel('Find games').fill(suffix);
  const matches = picker.getByRole('list', { name: 'Matching games' });
  for (const game of [first, second]) {
    await matches
      .getByRole('listitem')
      .filter({ hasText: game.title })
      .getByRole('checkbox')
      .check();
  }
  await picker.getByRole('button', { name: 'Use these games' }).click();
  await expect(
    page.getByText('Games saved. The website updates within a few seconds.'),
  ).toBeVisible();

  const viewOnSite = page.getByRole('link', { name: 'View on site (opens in a new tab)' });
  const href = (await viewOnSite.getAttribute('href')) ?? '';
  const publicPath = new URL(href).pathname;
  expect(href.startsWith(WEB_TEST_ORIGIN)).toBe(true);
  expect(publicPath).toMatch(/^\/collection\//);

  const site = await openWebsite(context);
  await expectOnWebsite(site, publicPath, async () => {
    await expect(site.getByRole('heading', { level: 1, name: title })).toBeVisible();
    const links = await site
      .locator('main a[href^="/games/"]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('href') ?? ''));
    expect([...new Set(links)]).toEqual([gamePath(first), gamePath(second)]);
  });

  // A draft again: the website no longer has the page.
  await page.getByRole('radio', { name: /^Draft/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Collection saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expect(viewOnSite).toBeHidden();
  await expect
    .poll(async () => (await fetch(`${WEB_TEST_ORIGIN}${publicPath}`)).status, {
      timeout: WEBSITE_CATCH_UP_MS,
    })
    .toBe(404);
});
