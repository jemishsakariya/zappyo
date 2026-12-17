/**
 * P6-FE-08: reporting a problem with a game, on the real website and API, with the bot check faked
 * (`support/bot-check-fake.ts`, no request reaches Cloudflare). Each test publishes a game of its own and
 * deletes it (and so its reports) afterwards. "Report a problem" under the game opens the dialog with no
 * reason chosen; the player's timeout screen opens it with "Game not loading" chosen. The report carries
 * the game's build, the page address and the window size.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';

import { fakeBotCheck, PASSING_BOT_CHECK_TOKEN } from './support/bot-check-fake';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';
import { gameDomain, refreshGame } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';
import { forgetRateLimits, gameReportsOf } from './support/inbox-state';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SENT_TOAST = 'Report sent. Thank you.';

let game: TestGame;

test.beforeEach(async ({ request }) => {
  await forgetRateLimits(['game-report']);
  game = await createDraftGame();
  await publishGame(game);
  await refreshGame(request, game.slug);
});

test.afterEach(async () => {
  await removeGame(game);
});

/** "Report a problem" under the game, in the panel with the game's title. */
function panelReportButton(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 1 }) })
    .getByRole('button', { name: 'Report a problem' });
}

async function openGamePage(page: Page): Promise<void> {
  await fakeBotCheck(page, 'pass');
  const response = await page.goto(`/games/${game.slug}`);
  expect(response?.status()).toBe(200);
}

async function openDialog(page: Page) {
  await panelReportButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Security check (test)')).toBeVisible();
  return dialog;
}

test('a report is sent with the game’s build, the page and the window size, then a toast confirms it', async ({
  page,
}) => {
  await openGamePage(page);
  // The bot check loads only once the dialog opens.
  await expect(page.locator('[data-fake-bot-check]')).toHaveCount(0);
  const dialog = await openDialog(page);
  await expect(dialog.getByText(`Tell us what is wrong with ${game.title}.`)).toBeVisible();
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);

  await dialog.getByRole('radio', { name: 'Broken controls' }).check();
  await dialog.getByLabel('Details (optional)').fill('Space does <b>nothing</b>.');
  await dialog.getByLabel('Your email (optional)').fill('player@example.test');

  const sent = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().endsWith(`/api/v1/games/${game.slug}/reports`),
  );
  await dialog.getByRole('button', { name: 'Send report' }).click();
  const request = await sent;
  const size = await page.evaluate(
    () => `${String(window.innerWidth)}x${String(window.innerHeight)}`,
  );
  const pageUrl = new URL(`/games/${game.slug}`, page.url()).toString();
  expect(request.headers()['idempotency-key']).toMatch(UUID);
  expect(request.postDataJSON()).toEqual({
    reason: 'BROKEN_CONTROLS',
    message: 'Space does <b>nothing</b>.',
    reporterEmail: 'player@example.test',
    buildId: game.buildId,
    pageUrl,
    viewport: size,
    botCheckToken: PASSING_BOT_CHECK_TOKEN,
  });

  await expect(page.getByText(SENT_TOAST)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(panelReportButton(page)).toBeFocused();
  expect(await gameReportsOf(game.gameId)).toEqual([
    {
      reason: 'BROKEN_CONTROLS',
      message: 'Space does <b>nothing</b>.',
      reporter_email: 'player@example.test',
      build_id: game.buildId,
      page_url: pageUrl,
      viewport: size,
    },
  ]);
});

test('a reason is needed, focus stays in the dialog, and Esc closes it', async ({ page }) => {
  await openGamePage(page);
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByText('Choose what is wrong.')).toBeVisible();

  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(panelReportButton(page)).toBeFocused();
  expect(await gameReportsOf(game.gameId)).toEqual([]);
});

test('a rate limit says how long to wait and keeps the answers', async ({ page }) => {
  await openGamePage(page);
  // Answered here: the real limit (10 an hour) is shared by every test from this address.
  await page.route(`**/api/v1/games/${game.slug}/reports`, (route) =>
    route.fulfill({
      status: 429,
      headers: { 'retry-after': '3600' },
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'test' },
      }),
    }),
  );
  const dialog = await openDialog(page);
  await dialog.getByRole('radio', { name: 'Other' }).check();
  await dialog.getByLabel('Details (optional)').fill('The music is too loud.');
  await dialog.getByRole('button', { name: 'Send report' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('Too many tries. Try again in 1 hour.');
  await expect(dialog.getByRole('radio', { name: 'Other' })).toBeChecked();
  await expect(dialog.getByLabel('Details (optional)')).toHaveValue('The music is too loud.');
});

test('the player’s timeout screen opens the dialog with “Game not loading” chosen', async ({
  page,
  request,
}) => {
  await withClient((client) =>
    client.query(`update game_runtime_configs set loading_timeout_seconds = 5 where game_id = $1`, [
      game.gameId,
    ]),
  );
  await refreshGame(request, game.slug);
  // The game's address never answers, so the frame never loads and the player times out. (A page without
  // the SDK counts as ready once it loads.)
  await page.route(`http://${game.gameKey}.${gameDomain()}/**`, () => undefined);
  await openGamePage(page);
  await page.getByRole('button', { name: `Play ${game.title}` }).click();

  const timeout = page
    .getByRole('alert')
    .filter({ hasText: 'This game is taking too long to load.' });
  await expect(timeout).toBeVisible({ timeout: 15_000 });
  const playerReport = timeout.getByRole('button', { name: 'Report a problem' });
  await playerReport.click();

  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  await expect(dialog.getByRole('radio', { name: 'Game not loading' })).toBeChecked();
  await expect(dialog.getByText('Security check (test)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText(SENT_TOAST)).toBeVisible();
  expect((await gameReportsOf(game.gameId)).map((report) => report.reason)).toEqual([
    'NOT_LOADING',
  ]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

for (const theme of ['dark', 'light']) {
  test(`the open dialog has no accessibility violations in the ${theme} theme`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === 'firefox',
      'Headless Firefox crashes while axe reads the form with its field messages; Chromium and WebKit check it (P8-FE-05).',
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGamePage(page);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    const dialog = await openDialog(page);
    await dialog.getByRole('button', { name: 'Send report' }).click();
    await expect(dialog.getByText('Choose what is wrong.')).toBeVisible();
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}
