/**
 * P2-AD-19: a build's private preview in a real browser, against the real API, storage and worker. A ready
 * build is opened from its card with a full page load; only that page's security policy lets it frame the
 * game hosts; the shared player plays the API's preview address; no admin cookie goes to the game host.
 *
 * The game host itself is answered here: this test checks the panel. The whole path through the real
 * proxy, its token check and the game's own headers is end-to-end scenario 5
 * (tests/e2e/scenarios/05-admin-previews-the-game.spec.ts).
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page, type Request } from '@playwright/test';
import { fixtureBytes } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { watchForViolations } from './support/csp-watch';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';

/** The worker scans and unpacks the build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;
const GAME_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Preview game</title></head>
<body><main><h1>Running in the preview</h1></main></body></html>`;

/** Answers every request to a game host with a tiny game; returns the requests it saw. */
async function answerGameHosts(page: Page): Promise<Request[]> {
  const seen: Request[] = [];
  await page.route(
    (url) => url.hostname.endsWith('.games.localhost'),
    async (route) => {
      seen.push(route.request());
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: GAME_PAGE,
      });
    },
  );
  return seen;
}

async function uploadReadyBuild(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/builds`);
  const button = page
    .getByRole('group', { name: 'Upload a build' })
    .getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  const chooser = await clickUntil(button, () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({
    name: 'html5-minimal.zip',
    mimeType: 'application/zip',
    buffer: fixtureBytes('html5-minimal.zip'),
  });
  await expect(
    page.getByRole('region', { name: 'Version 1' }).getByText('This version is ready.'),
  ).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
}

/** The address the browser loaded the current document at (not a client-side route change). */
function documentAddress(page: Page): Promise<string> {
  return page.evaluate(() => performance.getEntriesByType('navigation')[0]?.name ?? '');
}

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a ready build plays in its private preview, framed only there', async ({ page }) => {
  test.slow();
  const violations = await watchForViolations(page);
  const gameHostRequests = await answerGameHosts(page);
  const game = await createTestGame(page, `Preview Game ${randomBytes(3).toString('hex')}`, []);
  await uploadReadyBuild(page, game.id);

  const card = page.getByRole('region', { name: 'Version 1' });
  await card.getByRole('link', { name: 'Preview' }).click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds/[^/]+/preview$`));
  await expect(page.getByRole('heading', { level: 2, name: 'Preview of version 1' })).toBeVisible();
  expect(await documentAddress(page)).toBe(page.url());
  await expect(page.getByRole('note')).toContainText('treat it as untrusted');

  // Only the preview page may frame the game hosts.
  const previewPolicy = (await page.request.get(page.url())).headers()['content-security-policy'];
  expect(previewPolicy).toContain('frame-src http://*.games.localhost:8080;');
  expect(previewPolicy).toContain("frame-ancestors 'none'");
  const buildPage = page.url().replace(/\/preview$/, '');
  const buildPolicy = (await page.request.get(buildPage)).headers()['content-security-policy'];
  expect(buildPolicy).toContain("frame-src 'none'");

  await page.getByRole('button', { name: /^Play / }).click();
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'Running in the preview' }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Player events' })).toContainText('Ready after');

  // The frame loaded the API's preview address on this game's preview host, without any cookie.
  const [first] = gameHostRequests;
  expect(first?.url()).toMatch(
    new RegExp(`^http://preview-${game.gameKey}\\.games\\.localhost:8080/[^/]+/[^/]+/index\\.html`),
  );
  for (const request of gameHostRequests) {
    expect(await request.headerValue('cookie')).toBeNull();
  }
  expect(await page.locator('iframe').getAttribute('sandbox')).not.toContain(
    'allow-top-navigation',
  );

  // The radios are visually hidden inside their labels: a person clicks the label.
  await page
    .getByRole('group', { name: 'Device width' })
    .getByText('Phone', { exact: true })
    .click();
  await expect(page.getByRole('radio', { name: 'Phone' })).toBeChecked();
  await expect(page.locator('[data-device="phone"]')).toBeVisible();
  // The panel around the game; the uploaded game's own markup is not the panel's to check.
  expect((await new AxeBuilder({ page }).exclude('iframe').analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('button', { name: /^Play / })).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('the preview opened from the version history is loaded in full', async ({ page }) => {
  test.slow();
  await answerGameHosts(page);
  const game = await createTestGame(page, `Preview Game ${randomBytes(3).toString('hex')}`, []);
  await uploadReadyBuild(page, game.id);

  const history = page.getByRole('region', { name: 'Version history' });
  await history.getByRole('button', { name: 'Actions for Version 1' }).click();
  await page.getByRole('menuitem', { name: 'Preview' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Preview of version 1' })).toBeVisible();
  expect(await documentAddress(page)).toBe(page.url());

  // Back to the tab by the trail (a route change), then Back in the browser: the preview loads itself in
  // full again, so its own policy applies and the game can be framed.
  const previewUrl = page.url();
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Builds' })
    .click();
  await expect(history).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(previewUrl);
  await expect.poll(() => documentAddress(page)).toBe(previewUrl);
  await page.getByRole('button', { name: /^Play / }).click();
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'Running in the preview' }),
  ).toBeVisible();
});
