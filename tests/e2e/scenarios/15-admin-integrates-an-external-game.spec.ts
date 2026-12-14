/**
 * Scenario 15, "Admin integrates an authorised external iframe game" (kyp/testing.md section 4). An admin
 * adds the game site's domain to the trusted list in Settings, gives a game the external address of a real
 * game on that site, checks it on the Game configuration tab (the API really fetches the page and reads its
 * embedding headers), publishes it, and the website's game page loads the game's own page inside our frame.
 *
 * The game is a MarketJS demo game (the owner's candidate sources, kyp/backend/game-pipeline.md section 12;
 * MarketJS offers these games for embedding in iframes). The test reaches a third-party site, so it runs only
 * where `E2E_EXTERNAL_GAMES=true`: in CI (decision 0022). The sandbox it is written in has no route there.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import { waitForHydration } from '@admin-tests/hydration';
import {
  holdGamesSettings,
  readGamesSettings,
  writeGamesSettings,
  type GamesSettingsGroup,
} from '@admin-tests/settings';
import { readTestGame } from '@admin-tests/games';
import { csrfToken } from '@admin-tests/categories';
import { optionalEnv } from '@admin-tests/test-env';

import { ADMIN_TEST_ORIGIN, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import {
  confirmStatusAction,
  createTestCategory,
  deleteTestCategories,
  fillPublishRequirements,
  missingForPublish,
  openPublication,
  publicGameStatus,
  uploadGameImage,
} from '../fixtures/publication';
import { gameFrame, pressPlay, refreshGameOnWebsite, WEB_TEST_ORIGIN } from '../fixtures/website';

/** The site's domain, as the admin types it into the trusted list. */
const GAME_DOMAIN = 'marketjs.com';
/** A MarketJS demo game, served from a subdomain of the trusted domain. */
const GAME_ADDRESS = 'https://cdn-factory.marketjs.com/en/cool-pong/index.html';

test.skip(
  optionalEnv('E2E_EXTERNAL_GAMES') !== 'true',
  'Reaches a third-party game site: runs in CI, where E2E_EXTERNAL_GAMES=true.',
);

let releaseSettings: (() => Promise<void>) | undefined;
let settingsBefore: GamesSettingsGroup | undefined;

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test.afterEach(async ({ page }) => {
  try {
    if (settingsBefore !== undefined) {
      await writeGamesSettings(page, settingsBefore.values);
    }
  } finally {
    settingsBefore = undefined;
    await releaseSettings?.();
    releaseSettings = undefined;
  }
});
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('an external game is trusted, checked, published and loaded on the game page', async ({
  page,
}) => {
  // The Games settings are shared by every browser project: the others wait for this one to finish.
  test.setTimeout(600_000);
  const suffix = randomBytes(3).toString('hex');
  const title = `External Game ${suffix}`;
  const imageId = await uploadGameImage(page);
  const category = await createTestCategory(page, { name: `Scenario 15 ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await fillPublishRequirements(page, game.id, imageId, { external: false });
  const moved = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: {
      integrationMethod: 'EXTERNAL_URL',
      updatedAt: (await readTestGame(page, game.id)).updatedAt,
    },
  });
  expect(moved.status()).toBe(200);
  expect(await missingForPublish(page, game.id)).toContain('activeBuild');

  // 1. The admin trusts the site's domain in Settings.
  releaseSettings = await holdGamesSettings();
  settingsBefore = await readGamesSettings(page);
  await page.goto('/system/settings/games');
  const settings = page.getByRole('form', { name: 'Games settings' });
  await waitForHydration(settings);
  const domains = settings.getByRole('textbox', { name: 'Trusted external domains' });
  await domains.fill([...settingsBefore.values.trustedExternalDomains, GAME_DOMAIN].join('\n'));
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Games settings saved')).toBeVisible();

  // 2. The address is checked for real: the page answers, is HTML, and lets our website frame it.
  await page.goto(`/games/${game.id}/configuration`);
  const address = page.getByRole('form', { name: 'Game address' });
  await waitForHydration(address);
  await address.getByRole('textbox', { name: /Game address/ }).fill(GAME_ADDRESS);
  await address.getByRole('button', { name: 'Check URL' }).click();
  await expect(page.getByText('Address checked and saved')).toBeVisible({ timeout: 30_000 });
  await expect(
    address.getByRole('list', { name: 'Address checks' }).getByRole('listitem'),
  ).toHaveText([
    /Uses HTTPS: passed/,
    /The domain is on the allowed list: passed/,
    /The page answers: passed/,
    /The page allows being embedded: passed/,
  ]);
  expect(await missingForPublish(page, game.id)).toEqual([]);

  // 3. Published from the Publication tab.
  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish');
  await expect(page.getByText('Game published')).toBeVisible();
  expect(await publicGameStatus(game.slug)).toBe(200);
  await refreshGameOnWebsite(game.slug);

  // 4. Played on the game page: our frame shows the site's page, which the CSP `frame-src` lets through.
  await page.goto(`${WEB_TEST_ORIGIN}/games/${game.slug}`);
  await pressPlay(page, { ...game, title, buildId: '' });
  await expect(gameFrame(page)).toHaveAttribute('src', GAME_ADDRESS);
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'Restart the game' })).toBeEnabled();
  // A frame the CSP blocks is left on an error page; this one holds the game's own document.
  await expect
    .poll(() => page.frames().map((frame) => frame.url()), { timeout: 30_000 })
    .toContain(GAME_ADDRESS);
  // The frame holds the game's own document: its title and its canvas. Whether the game's script then
  // starts is the game site's choice, not Zappyo's: in CI this game's script leaves its canvas unsized inside
  // a frame on our test site, while it sizes it on its own page (kyp/frontend/game-player.md section 14).
  const external = page.frames().find((frame) => frame.url() === GAME_ADDRESS);
  expect(await external?.title()).toBe('Cool Pong');
  await expect(page.frameLocator('iframe').locator('canvas#canvas')).toBeAttached();
});
