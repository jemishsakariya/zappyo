/**
 * P8-FE-12, cross-origin isolated games verified (kyp/frontend/plans/phase-8-production-hardening.md,
 * kyp/frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md). Our threaded test game
 * (`sample-threaded-worker.zip`) is uploaded, processed and published the real way, and played on the
 * website from the test proxy (`fixtures/game-host.ts`). Its page starts a worker of the build; the two share
 * a `SharedArrayBuffer` and the worker writes 42 into it with `Atomics`. The game reports whether it is
 * cross-origin isolated and what the worker wrote (`playAndReadReport`).
 *
 * With the game's "Cross-origin isolation" on, the website's game page is itself isolated (its own
 * `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`), so the framed game is too. Off, nothing
 * on the page changes and the game has no shared memory.
 */
import { expect, test, type Page, type Response } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  publishedFileUrl,
  routeGameHostsToProxy,
  startGameHost,
  type ProxyContainer,
} from '../fixtures/game-host';
import { deleteTestCategories } from '../fixtures/publication';
import {
  gameFrame,
  pressPlay,
  publishRealBuild,
  WEB_TEST_ORIGIN,
  type RealBuildGame,
} from '../fixtures/website';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

// Games first: a category that still has games cannot be deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** What the threaded game reported once its worker answered (or could not). */
interface GameReport {
  crossOriginIsolated: string | null;
  sharedMemory: string | null;
}

/**
 * Presses Play, waits for the game's frame and for the game's report. The game writes it on its `<html>`
 * and also asks its own host for `report?…` with it. The test reads that request: Playwright's Firefox
 * cannot look inside a frame on a cross-origin isolated page (it sees the frame with no address), while
 * every browser shows the request.
 */
async function playAndReadReport(page: Page, game: RealBuildGame): Promise<GameReport> {
  const reportUrl = publishedFileUrl(game.gameKey, game.buildId, 'report').href;
  const report = page.waitForRequest((request) => request.url().startsWith(`${reportUrl}?`), {
    timeout: 30_000,
  });
  await pressPlay(page, game);
  await expect(gameFrame(page)).toHaveAttribute(
    'src',
    publishedFileUrl(game.gameKey, game.buildId, 'index.html').href,
  );
  const query = new URL((await report).url()).searchParams;
  return {
    crossOriginIsolated: query.get('crossOriginIsolated'),
    sharedMemory: query.get('sharedMemory'),
  };
}

/** The isolation headers a page answer carried. */
function isolationHeaders(response: Response | null): Record<string, string | undefined> {
  const headers = response?.headers() ?? {};
  return {
    'cross-origin-opener-policy': headers['cross-origin-opener-policy'],
    'cross-origin-embedder-policy': headers['cross-origin-embedder-policy'],
  };
}

const ISOLATED_PAGE_HEADERS = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
};
const PLAIN_PAGE_HEADERS = {
  'cross-origin-opener-policy': undefined,
  'cross-origin-embedder-policy': undefined,
};

/** Whether the top-level document is cross-origin isolated. */
async function pageIsIsolated(page: Page): Promise<boolean> {
  return page.evaluate(() => window.crossOriginIsolated);
}

test('with isolation on, the game page is isolated and the threaded game shares memory with its worker', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'sample-threaded-worker.zip', {
    playerSettings: { isCrossOriginIsolated: true },
  });
  await routeGameHostsToProxy(page, proxy);
  const response = await page.goto(`${WEB_TEST_ORIGIN}/games/${game.slug}`);
  expect(response?.status()).toBe(200);
  expect(isolationHeaders(response)).toEqual(ISOLATED_PAGE_HEADERS);
  expect(await pageIsIsolated(page)).toBe(true);
  // No ad slot on that page: ads are off around an isolated game.
  await expect(page.locator('[data-ad-placement]')).toHaveCount(0);

  expect(await playAndReadReport(page, game)).toEqual({
    crossOriginIsolated: 'true',
    sharedMemory: '42',
  });
  // The game's frame is the only frame on the page.
  await expect(page.locator('iframe')).toHaveCount(1);
});

test('with isolation off, the game page is unchanged and the game has no shared memory', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'sample-threaded-worker.zip');
  await routeGameHostsToProxy(page, proxy);
  const response = await page.goto(`${WEB_TEST_ORIGIN}/games/${game.slug}`);
  expect(response?.status()).toBe(200);
  expect(isolationHeaders(response)).toEqual(PLAIN_PAGE_HEADERS);
  expect(await pageIsIsolated(page)).toBe(false);

  expect(await playAndReadReport(page, game)).toEqual({
    crossOriginIsolated: 'false',
    sharedMemory: 'unavailable',
  });
});

test('an isolated game page reached by a link is a full page load, and a link away from it is one too', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'sample-threaded-worker.zip', {
    playerSettings: { isCrossOriginIsolated: true },
  });
  await routeGameHostsToProxy(page, proxy);
  const categoryAnswer = await page.goto(`${WEB_TEST_ORIGIN}/category/${game.categorySlug}`);
  expect(isolationHeaders(categoryAnswer)).toEqual(PLAIN_PAGE_HEADERS);
  expect(await pageIsIsolated(page)).toBe(false);

  // The game's tile is a client-side link; arriving on the isolated page loads a new document.
  const gameDocument = page.waitForResponse(
    (answer) =>
      answer.url() === `${WEB_TEST_ORIGIN}/games/${game.slug}` &&
      answer.request().resourceType() === 'document',
    { timeout: 30_000 },
  );
  await page.getByRole('link', { name: game.title }).first().click();
  await page.waitForURL(`${WEB_TEST_ORIGIN}/games/${game.slug}`);
  expect(isolationHeaders(await gameDocument)).toEqual(ISOLATED_PAGE_HEADERS);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(game.title);
  await expect.poll(() => pageIsIsolated(page)).toBe(true);
  expect(await playAndReadReport(page, game)).toEqual({
    crossOriginIsolated: 'true',
    sharedMemory: '42',
  });

  // Leaving by a link loads the other page as a document of its own, not isolated.
  const categoryDocument = page.waitForResponse(
    (answer) =>
      new URL(answer.url()).pathname === `/category/${game.categorySlug}` &&
      answer.request().resourceType() === 'document',
    { timeout: 30_000 },
  );
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: /^Real Builds / })
    .click();
  await page.waitForURL(`${WEB_TEST_ORIGIN}/category/${game.categorySlug}`);
  expect(isolationHeaders(await categoryDocument)).toEqual(PLAIN_PAGE_HEADERS);
  await expect.poll(() => pageIsIsolated(page)).toBe(false);
});
