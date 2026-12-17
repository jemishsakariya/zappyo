/**
 * Scenario 12, "An unpublished game is gone everywhere" (kyp/testing.md section 4; P3-PL-04). Scenario 11
 * covers the admin side and the lists; this one follows a real build. A game published through the admin
 * panel is on its page, in a homepage section, on its category page, in search and on its game host. Once
 * hidden from the Publication tab, its page answers `404`, the lists and the homepage stop showing it, and
 * its game host stops serving its files.
 */
import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  askProxy,
  publishedFileUrl,
  startGameHost,
  type ProxyContainer,
} from '../fixtures/game-host';
import {
  createManualSection,
  deleteTestSectionsAndCollections,
  expectGameOnLists,
  expectOnWebsite,
  gamePath,
  openWebsite,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { confirmStatusAction, deleteTestCategories } from '../fixtures/publication';
import { publishRealBuild, WEB_TEST_ORIGIN } from '../fixtures/website';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

test.afterEach(deleteTestSectionsAndCollections);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The status the website answers for a path, read without a browser. */
async function websiteStatus(path: string): Promise<number> {
  return (await fetch(`${WEB_TEST_ORIGIN}${path}`, { redirect: 'manual' })).status;
}

test('a hidden game leaves its page, the lists, the homepage and its game host', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-canvas-plain.zip', { publishWith: 'panel' });
  const suffix = game.title.split(' ').at(-1) ?? '';
  const sectionTitle = `Scenario 12 picks ${suffix}`;
  await createManualSection(page, sectionTitle, [game.id]);
  const gameFile = publishedFileUrl(game.gameKey, game.buildId, 'index.html');
  const lists = { categorySlug: game.categorySlug, searchText: suffix };

  const site = await openWebsite(context);
  const section = site.getByRole('region', { name: sectionTitle, exact: true });
  await expectOnWebsite(site, '/', async () => {
    await expect(section.locator(`a[href="${gamePath(game)}"]`).first()).toBeVisible();
  });
  expect(await websiteStatus(gamePath(game))).toBe(200);
  await expectGameOnLists(site, game, { ...lists, listed: true });
  await expect
    .poll(async () => (await askProxy(proxy, gameFile)).status, { timeout: 30_000 })
    .toBe(200);

  // The admin's page is on the Publication tab after publishing.
  await confirmStatusAction(page, 'Hide', `Hide '${game.title}'?`, 'Hide game');
  await expect(page.getByText('Game hidden')).toBeVisible();

  await expect
    .poll(() => websiteStatus(gamePath(game)), { timeout: WEBSITE_CATCH_UP_MS })
    .toBe(404);
  const response = await site.goto(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
  expect(response?.status()).toBe(404);
  await expect(site.locator('iframe')).toHaveCount(0);

  await expectGameOnLists(site, game, { ...lists, listed: false });
  // A section with nothing left to show is left out of the homepage.
  await expectOnWebsite(site, '/', async () => {
    await expect(site.getByRole('heading', { level: 1 })).toBeAttached();
    await expect(section).toHaveCount(0);
    await expect(site.locator(`main a[href="${gamePath(game)}"]`)).toHaveCount(0);
  });
  // The game host asks the API again within seconds (it keeps an answer for 5 seconds).
  await expect
    .poll(async () => (await askProxy(proxy, gameFile)).status, { timeout: 30_000 })
    .toBe(404);
});
