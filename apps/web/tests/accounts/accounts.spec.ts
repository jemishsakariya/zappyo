/**
 * P3-FE-15: player accounts on the website, against the real API. Registration is a setting of the
 * whole site, so these tests run in the "Accounts Chromium" project after the others (playwright.config.ts)
 * and one at a time: they open registration first and close it at the end.
 */
import { type APIRequestContext } from '@playwright/test';

import {
  ACCOUNT_PASSWORD as PASSWORD,
  accountLink,
  forgetAccountRateLimits,
  isEmailVerified,
  issueEmailLinkToken,
  logIn,
  registerPlayer,
  setRegistrationOpen,
  uniqueEmail,
} from '../support/account-state';
import { fakeBotCheck } from '../support/bot-check-fake';
import { expect, test } from '../support/csp-test';
import { withClient } from '../support/database';
import { refreshGame } from '../support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from '../support/game-state';

test.describe.configure({ mode: 'serial' });

const createdEmails: string[] = [];

/** A player made straight through the API, for the tests that start logged out with an account. */
let player: { name: string; email: string };

async function registerThroughApi(
  request: APIRequestContext,
  baseURL: string,
  name: string,
  email: string,
): Promise<void> {
  await registerPlayer(request, baseURL, name, email);
  createdEmails.push(email);
}

test.beforeAll(async ({ request, baseURL }) => {
  if (baseURL === undefined) {
    throw new Error('The website address is missing from the Playwright config.');
  }
  await forgetAccountRateLimits();
  await setRegistrationOpen(request, true);
  player = { name: 'Rowan', email: uniqueEmail('player') };
  await registerThroughApi(request, baseURL, player.name, player.email);
});

// The suite logs in more often than the API allows from one address in ten minutes.
test.beforeEach(async () => {
  await forgetAccountRateLimits();
});

test.afterAll(async ({ request }) => {
  await setRegistrationOpen(request, false);
  await withClient((client) =>
    client.query(`delete from player_users where email = any($1::text[])`, [createdEmails]),
  );
});

test('a visitor creates an account, logs in and sees it in the header', async ({ page }) => {
  const email = uniqueEmail('new');
  createdEmails.push(email);
  // The sign-up form needs the bot check (decision 0029); the fake gives the token the test API accepts.
  await fakeBotCheck(page, 'pass');

  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/login');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL('/register');

  await page.getByLabel('Name').fill('Juniper');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('email');

  await page.getByRole('link', { name: 'Go to log in' }).click();
  await logIn(page, email);
  await expect(page).toHaveURL('/');
  await expect(accountLink(page, 'Juniper')).toHaveText('J');

  await accountLink(page, 'Juniper').click();
  await expect(page.getByText(`Logged in as ${email}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a new link' })).toBeVisible();
});

test('a wrong password says so and keeps the player logged out', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, player.email, 'not the password');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'The email or password is not right.',
  );
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
});

test('/account sends a visitor to log in and back again', async ({ page }) => {
  await page.goto('/account');
  await expect(page).toHaveURL('/login?next=%2Faccount');
  await logIn(page, player.email);
  await expect(page).toHaveURL('/account');
  await expect(page.getByText(`Logged in as ${player.email}`)).toBeVisible();
});

test('a "next" address on another site is ignored after logging in', async ({ page }) => {
  await page.goto('/login?next=https%3A%2F%2Fexample.com%2Fsteal');
  await logIn(page, player.email);
  await expect(page).toHaveURL('/');
  await expect(accountLink(page, player.name)).toBeVisible();
});

test('logging out forgets the player', async ({ page }) => {
  await page.goto('/login?next=%2Faccount');
  await logIn(page, player.email);
  await expect(page).toHaveURL('/account');

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
});

test('the link in the confirmation email confirms the address', async ({ page }) => {
  const token = await issueEmailLinkToken(player.email, 'EMAIL_VERIFY');
  await page.goto(`/verify-email?token=${token}`);
  await expect(page.getByText('Your email is confirmed. Thank you!')).toBeVisible();
  expect(await isEmailVerified(player.email)).toBe(true);

  // A link works once.
  await page.reload();
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
});

test('a reset link sets a new password', async ({ page, request, baseURL }) => {
  if (baseURL === undefined) {
    throw new Error('The website address is missing from the Playwright config.');
  }
  const email = uniqueEmail('reset');
  await registerThroughApi(request, baseURL, 'Sorrel', email);
  const newPassword = 'amber harbour 77';

  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  // The login page has an Email field too: wait for the new page before filling it.
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('main').getByRole('status')).toBeVisible();

  const token = await issueEmailLinkToken(email, 'PASSWORD_RESET');
  await page.goto(`/reset-password?token=${token}`);
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Set my new password' }).click();
  await expect(page.getByText('Your new password is set. Log in with it.')).toBeVisible();

  await page.goto('/login');
  await logIn(page, email, newPassword);
  await expect(accountLink(page, 'Sorrel')).toBeVisible();
});

test('deleting the account needs the password, then the player cannot log in', async ({
  page,
  request,
  baseURL,
}) => {
  if (baseURL === undefined) {
    throw new Error('The website address is missing from the Playwright config.');
  }
  const email = uniqueEmail('delete');
  await registerThroughApi(request, baseURL, 'Bramble', email);
  await page.goto('/login?next=%2Faccount');
  await logIn(page, email);
  await expect(page).toHaveURL('/account');

  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Your password').fill('not the password');
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();

  await dialog.getByLabel('Your password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();

  await page.goto('/login');
  await logIn(page, email);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'The email or password is not right.',
  );
});

test.describe('with a game', () => {
  let game: TestGame;

  test.beforeEach(async ({ request }) => {
    game = await createDraftGame();
    await publishGame(game);
    await refreshGame(request, game.slug);
  });

  test.afterEach(async () => {
    await removeGame(game);
  });

  test('a logged-in player votes with the CSRF token, and the vote is kept', async ({ page }) => {
    await page.goto('/login');
    await logIn(page, player.email);
    await expect(accountLink(page, player.name)).toBeVisible();

    await page.goto(`/games/${game.slug}`);
    const like = page.getByRole('button', { name: /^Like/ });
    await expect(like).toBeEnabled();
    const vote = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().includes('/rating'),
    );
    await like.click();
    expect((await vote).headers()['x-csrf-token']).toMatch(/.+/);
    await expect(like).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(like).toBeEnabled();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
  });
});

test('at 360px the header fits with "Log in", and the search opens across it', async ({ page }) => {
  // P3-FE-17: the fullest header (registration open) on the narrowest phone.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Log in' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

  const search = header.getByRole('search');
  expect((await search.boundingBox())?.width).toBe(44);
  await header.getByRole('searchbox', { name: 'Search games' }).click();
  expect((await search.boundingBox())?.width).toBeGreaterThan(300);
  await page.keyboard.type('star');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/search?q=star');
});

test('with registration closed the account pages are gone and the header has no "Log in"', async ({
  page,
  request,
}) => {
  await setRegistrationOpen(request, false);

  await page.goto('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Favorites' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toHaveCount(0);
  for (const path of ['/login', '/register', '/account', '/forgot-password']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});
