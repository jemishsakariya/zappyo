/**
 * P4-AD-17: a redirect made on the admin panel's Redirects screen (P4-AD-04) is followed by the website
 * (P4-FE-06): the old path answers one permanent redirect (`308`, which search engines treat as `301`) to
 * the new one, and a browser that opens the old path lands on the game. A slug change's own redirect is in
 * scenario 20 and `cache-refresh.spec.ts`.
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestContent, trackTestRedirectPath, websiteFirstHop } from '../fixtures/cms-content';
import { deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import {
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);
test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a redirect added on the Redirects screen sends visitors from the old path to the game', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `Redirected ${suffix}`, [
    `Redirected Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }
  const oldPath = `/games/old-arcade-${suffix}`;
  trackTestRedirectPath(page, oldPath);
  expect(await websiteFirstHop(oldPath)).toBe('404');

  await page.goto('/seo/redirects');
  const newRedirect = page.getByRole('button', { name: 'New redirect' }).first();
  await waitForHydration(newRedirect);
  await newRedirect.click();
  const dialog = page.getByRole('dialog', { name: 'New redirect' });
  await dialog.getByLabel('Old path (required)').fill(oldPath);
  await dialog.getByLabel('New path (required)').fill(gamePath(game));
  await dialog.getByRole('button', { name: 'Add redirect' }).click();
  await expect(
    page.getByText('Redirect added. The website updates within a few seconds.'),
  ).toBeVisible();
  // Listed: a table row on a wide screen, a card on a phone.
  await expect(page.getByRole('main').getByText(oldPath, { exact: true }).first()).toBeVisible();

  await expect
    .poll(() => websiteFirstHop(oldPath), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(`308 ${gamePath(game)}`);
  const site = await openWebsite(context);
  await site.goto(`${WEB_TEST_ORIGIN}${oldPath}`);
  await expect(site).toHaveURL(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
  await expect(site.getByRole('heading', { level: 1, name: game.title })).toBeVisible();
});
