/**
 * P3-PL-02: the website's cached pages follow admin changes on their own. Each change is made in the admin
 * panel; the API queues its refresh job, the worker calls the website's `/internal/revalidate`, and the next
 * read of the page shows the change. Nothing here calls the refresh endpoint itself, except to check that a
 * call without the shared secret is refused. Publishing and hiding (scenarios 7 and 11), homepage sections
 * and featuring (`homepage-and-settings.spec.ts`) are covered beside this file.
 */
import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  confirmStatusAction,
  deleteTestCategories,
  openPublication,
} from '../fixtures/publication';
import {
  expectOnWebsite,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The status the website answers for a page, read straight (no browser cache). */
async function websiteStatus(path: string): Promise<number> {
  return (await fetch(`${WEB_TEST_ORIGIN}${path}`)).status;
}

/** The website's first answer for a page, `status location`, without following a redirect. */
async function websiteFirstHop(path: string): Promise<string> {
  const response = await fetch(`${WEB_TEST_ORIGIN}${path}`, { redirect: 'manual' });
  const location = response.headers.get('location');
  return location === null
    ? String(response.status)
    : `${response.status} ${new URL(location, WEB_TEST_ORIGIN).pathname}`;
}

test('a title, a slug, a category name and a hidden game reach the cached website pages on their own', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const categoryName = `Refresh ${suffix}`;
  const { category, games } = await publishedGamesInNewCategory(page, categoryName, [
    `Refresh Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }

  // The website has read (and cached) the game page and the category page.
  const site = await openWebsite(context);
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: game.title })).toBeVisible();
  });
  await expectOnWebsite(site, `/category/${category.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: categoryName })).toBeVisible();
  });

  // An edited title.
  const newTitle = `Renamed Game ${suffix}`;
  await page.goto(`/games/${game.id}/basic`);
  const basic = page.getByRole('form', { name: 'Basic' });
  await waitForHydration(basic.getByRole('button', { name: 'Save', exact: true }));
  await basic.getByLabel('Title (required)').fill(newTitle);
  await basic.getByLabel('Slug (required)').fill(game.slug);
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/games/${game.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
  });

  // A new slug: the new address shows the game, and the old one sends visitors there in one permanent hop
  // (the API stores the redirect; P4-FE-06).
  const newSlug = `renamed-game-${suffix}`;
  await page.reload();
  await waitForHydration(basic.getByRole('button', { name: 'Save', exact: true }));
  await basic.getByLabel('Slug (required)').fill(newSlug);
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.').last(),
  ).toBeVisible();
  await expectOnWebsite(site, `/games/${newSlug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newTitle })).toBeVisible();
  });
  await expect
    .poll(() => websiteFirstHop(`/games/${game.slug}`), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(`308 /games/${newSlug}`);

  // A renamed category.
  const newCategoryName = `Renamed Refresh ${suffix}`;
  await page.goto(`/categories/${category.id}`);
  const name = page.getByLabel('Name (required)');
  await waitForHydration(name);
  await name.fill(newCategoryName);
  // The slug follows the name while they match: kept, so the page stays at its address.
  await page.getByLabel('Slug (required)').fill(category.slug);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Category saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectOnWebsite(site, `/category/${category.slug}`, async () => {
    await expect(site.getByRole('heading', { level: 1, name: newCategoryName })).toBeVisible();
  });

  // Hidden: the game page answers 404 as soon as the refresh lands.
  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Hide', `Hide '${newTitle}'?`, 'Hide');
  await expect(page.getByText('Game hidden')).toBeVisible();
  await expect
    .poll(() => websiteStatus(`/games/${newSlug}`), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(404);
});

test('the website refuses a refresh call without the shared secret', async () => {
  const call = (headers: Record<string, string>) =>
    fetch(`${WEB_TEST_ORIGIN}/internal/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ tags: ['home'] }),
    });
  expect((await call({})).status).toBe(401);
  expect((await call({ [REVALIDATE_SECRET_HEADER]: 'not-the-secret' })).status).toBe(401);
});
