/**
 * Scenario 8, "A visitor discovers and plays a game" (kyp/testing.md section 4; P3-PL-04). A real build is
 * uploaded, processed and published through the admin panel and put in a hand-picked homepage section.
 * A visitor then finds it three ways (from the homepage, from its category and from the header search),
 * opens it, and plays it from the game host. Nothing of the game loads before Play. The game is then in
 * Recently played, and once hearted in Favorites, and both lists survive a reload.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  publishedFileUrl,
  routeGameHostsToProxy,
  startGameHost,
  watchGameHostRequests,
  type ProxyContainer,
} from '../fixtures/game-host';
import {
  createManualSection,
  deleteTestSectionsAndCollections,
  expectOnWebsite,
  gamePath,
  linksToGame,
  openWebsite,
} from '../fixtures/public-site';
import { deleteTestCategories } from '../fixtures/publication';
import {
  gameFrame,
  playButton,
  pressPlay,
  publishRealBuild,
  WEB_TEST_ORIGIN,
  type PublishedTestGame,
} from '../fixtures/website';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

// Sections first, then games: a category that still has games cannot be deleted.
test.afterEach(deleteTestSectionsAndCollections);
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** Follows a link to the game and checks its page opened, with nothing of the game loaded yet. */
async function openGameFrom(
  site: Page,
  link: ReturnType<Page['locator']>,
  game: PublishedTestGame,
) {
  await link.click();
  await expect(site).toHaveURL(`${WEB_TEST_ORIGIN}${gamePath(game)}`);
  await expect(site.getByRole('heading', { level: 1 })).toHaveText(game.title);
  await expect(playButton(site, game)).toBeVisible();
  await expect(gameFrame(site)).toHaveCount(0);
}

test('a visitor finds a game from the homepage, its category and search, and plays it', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-canvas-sdk.zip', { publishWith: 'panel' });
  const suffix = game.title.split(' ').at(-1) ?? '';
  const sectionTitle = `Scenario 8 picks ${suffix}`;
  await createManualSection(page, sectionTitle, [game.id]);

  const site = await openWebsite(context);
  await routeGameHostsToProxy(site, proxy);
  const requests = watchGameHostRequests(site);

  // From the homepage: the section the admin made.
  const section = site.getByRole('region', { name: sectionTitle, exact: true });
  await expectOnWebsite(site, '/', async () => {
    await expect(section.locator(`a[href="${gamePath(game)}"]`).first()).toBeVisible();
  });
  await openGameFrom(site, section.locator(`a[href="${gamePath(game)}"]`).first(), game);

  // From its category page.
  await site.goto(`${WEB_TEST_ORIGIN}/category/${game.categorySlug}`);
  await openGameFrom(site, linksToGame(site, game).first(), game);

  // From the header search.
  await site.goto(WEB_TEST_ORIGIN);
  const search = site.getByRole('searchbox', { name: 'Search games' });
  await search.fill(suffix);
  await search.press('Enter');
  await expect(site).toHaveURL(`${WEB_TEST_ORIGIN}/search?q=${suffix}`);
  await openGameFrom(site, linksToGame(site, game).first(), game);
  expect(requests).toEqual([]);

  await pressPlay(site, game);
  await expect(gameFrame(site)).toHaveAttribute(
    'src',
    publishedFileUrl(game.gameKey, game.buildId, 'index.html').href,
  );
  await expect(site.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
    { timeout: 30_000 },
  );

  // Hearted, then both of the visitor's lists hold it, before and after a reload.
  await site.getByRole('button', { name: 'Add to favorites' }).click();
  await expect(site.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  for (const path of ['/recently-played', '/favorites']) {
    await site.goto(`${WEB_TEST_ORIGIN}${path}`);
    await expect(linksToGame(site, game).first()).toBeVisible();
    await site.reload();
    await expect(linksToGame(site, game).first()).toBeVisible();
  }
});
