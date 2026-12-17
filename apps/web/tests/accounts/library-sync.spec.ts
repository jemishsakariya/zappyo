/**
 * P3-FE-16: a logged-in player's favorites, recently played games and saved game progress live in the
 * account (FE-0026). Two browser contexts stand for two devices. The game is played for real with the Canvas
 * SDK example (`support/example-game.ts`), and progress goes through the real SDK in the game frame.
 */
import { type Browser, type Frame, type Page } from '@playwright/test';
import { z } from 'zod';

import {
  accountLink,
  confirmEmail,
  forgetAccountRateLimits,
  logIn,
  registerPlayer,
  setRegistrationOpen,
  uniqueEmail,
} from '../support/account-state';
import { expect, test } from '../support/csp-test';
import { withClient } from '../support/database';
import { refreshGame, requireExample, serveExample } from '../support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from '../support/game-state';

test.describe.configure({ mode: 'serial' });

const FAVORITES_KEY = 'zappyo:favorites:v1';
const PLAYS_KEY = 'zappyo:recently-played:v1';

/** `GET /v1/me/favorites`: a page of game tiles. */
const AccountFavoritesSchema = z.object({ data: z.array(z.object({ slug: z.string() })) });

const createdEmails: string[] = [];
let player: { name: string; email: string };
let game: TestGame;
let siteOrigin: string;

/** The text one of the device lists keeps, or null. */
async function stored(page: Page, key: string): Promise<string | null> {
  return page.evaluate((storageKey) => window.localStorage.getItem(storageKey), key);
}

async function logInOn(page: Page): Promise<void> {
  await page.goto('/login');
  await logIn(page, player.email);
  await expect(accountLink(page, player.name)).toBeVisible();
}

/** The favorites the account keeps, read with the page's session. */
async function accountFavorites(page: Page): Promise<string[]> {
  const response = await page.request.get('/api/v1/me/favorites');
  const body = AccountFavoritesSchema.safeParse(await response.json());
  return body.success ? body.data.data.map((favorite) => favorite.slug) : [];
}

/** A second device: a new browser context with nothing stored. */
async function otherDevice(browser: Browser, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  return context.newPage();
}

/** Opens the game page, presses Play and waits for the game's ready screen; returns the game's frame. */
async function playGame(page: Page): Promise<Frame> {
  await serveExample(page, game, siteOrigin);
  await page.goto(`/games/${game.slug}`);
  await page.getByRole('button', { name: `Play ${game.title}` }).click();
  await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
  );
  const content = await (await page.locator('iframe').elementHandle()).contentFrame();
  if (content === null) {
    throw new Error('The game frame is missing.');
  }
  return content;
}

/** Calls the Game SDK inside the game, as the game's own code does. */
async function callSdk(frame: Frame, call: string): Promise<unknown> {
  return frame.evaluate(call);
}

test.beforeAll(async ({ request, baseURL }) => {
  if (baseURL === undefined) {
    throw new Error('The website address is missing from the Playwright config.');
  }
  siteOrigin = new URL(baseURL).origin;
  requireExample();
  await forgetAccountRateLimits();
  await setRegistrationOpen(request, true);
  player = { name: 'Wren', email: uniqueEmail('library') };
  await registerPlayer(request, baseURL, player.name, player.email);
  createdEmails.push(player.email);
  await confirmEmail(player.email);

  game = await createDraftGame();
  // The example saves its best score only when the game may use progress.
  await withClient((client) =>
    client.query(
      `update game_runtime_configs set sdk_capabilities = array['LIFECYCLE', 'PROGRESS'] where game_id = $1`,
      [game.gameId],
    ),
  );
  await publishGame(game);
  await refreshGame(request, game.slug);
});

test.beforeEach(async () => {
  await forgetAccountRateLimits();
});

test.afterAll(async ({ request }) => {
  await setRegistrationOpen(request, false);
  await removeGame(game);
  // The player's favorites, plays and progress go with the account.
  await withClient((client) =>
    client.query(`delete from player_users where email = any($1::text[])`, [createdEmails]),
  );
});

test('favorites saved before logging in join the account and show on another device', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto(`/games/${game.slug}`);
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  expect(await stored(page, FAVORITES_KEY)).toBe(JSON.stringify([game.slug]));

  await logInOn(page);
  await expect.poll(() => accountFavorites(page)).toEqual([game.slug]);

  const other = await otherDevice(browser, baseURL ?? '');
  try {
    await logInOn(other);
    await other.goto('/favorites');
    await expect(
      other.getByRole('main').locator(`a[href="/games/${game.slug}"]`).first(),
    ).toBeVisible();

    // Removing it on the second device removes it from the account.
    await other.getByRole('button', { name: `Remove ${game.title} from favorites` }).click();
    await expect.poll(() => stored(other, FAVORITES_KEY)).toBe('[]');
  } finally {
    await other.context().close();
  }

  // The first device takes the account's list when a page loads.
  await page.goto('/favorites');
  await expect.poll(() => stored(page, FAVORITES_KEY)).toBe('[]');
});

test('progress a game saves and the games played come back on another device', async ({
  page,
  browser,
  baseURL,
}) => {
  await logInOn(page);
  const frame = await playGame(page);
  expect(await callSdk(frame, 'window.ZappyoGameSDK.saveProgress({ best: 7 })')).toBe(true);

  const other = await otherDevice(browser, baseURL ?? '');
  try {
    await logInOn(other);
    const otherFrame = await playGame(other);
    expect(await callSdk(otherFrame, 'window.ZappyoGameSDK.loadProgress()')).toEqual({ best: 7 });

    // The first device's play reached the account: the second device lists it after its own.
    await other.goto('/recently-played');
    await expect(
      other.getByRole('main').locator(`a[href="/games/${game.slug}"]`).first(),
    ).toBeVisible();
  } finally {
    await other.context().close();
  }
});

test('logging out clears the lists on the device, and a visitor’s game gets no progress', async ({
  page,
}) => {
  await logInOn(page);
  await page.goto(`/games/${game.slug}`);
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await expect.poll(() => stored(page, FAVORITES_KEY)).toBe(JSON.stringify([game.slug]));

  // Logging in on this new device brought the account's plays.
  await expect.poll(() => stored(page, PLAYS_KEY)).toContain(game.slug);

  await page.goto('/account');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/');
  await expect.poll(() => stored(page, FAVORITES_KEY)).toBe('[]');
  await expect.poll(() => stored(page, PLAYS_KEY)).toBe('[]');

  const frame = await playGame(page);
  expect(await callSdk(frame, 'window.ZappyoGameSDK.loadProgress()')).toBeNull();
});
