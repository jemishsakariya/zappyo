/**
 * P2-FE-15, real-build verification (kyp/frontend/plans/phase-2-game-management.md), built with P2-AD-24 on
 * the end-to-end harness, and the website half of scenarios 13 and 14. Every game here is made the real
 * way: our example builds (P2-FE-12) uploaded through the admin panel, scanned and unpacked by the worker,
 * made live, published, and played on the website's game page from the game host: the local proxy asks the
 * API's game-origin check and serves the files from storage with the per-game headers
 * (`fixtures/game-host.ts`). Nothing about the game is answered by the test itself.
 *
 * Unity WebGL and an external game wait for the owner (a real Unity build, an authorised address); they are
 * listed as not verified in kyp/frontend/game-player.md section 14.
 */
import { expect, test, type Page, type Request } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  routeGameHostsToProxy,
  startGameHost,
  watchGameHostRequests,
  type ProxyContainer,
  type RouteOptions,
} from '../fixtures/game-host';
import { deleteTestCategories } from '../fixtures/publication';
import {
  gameFrame,
  pressPlay,
  publishRealBuild,
  WEB_TEST_ORIGIN,
  type PublishedTestGame,
} from '../fixtures/website';

/** Sandbox tokens a game frame must never have (kyp/frontend/game-player.md section 5). */
const FORBIDDEN_SANDBOX_TOKENS = [
  'allow-modals',
  'allow-downloads',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols',
  'allow-popups-to-escape-sandbox',
];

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

/** Every value the game page's progress bar showed, recorded in the page from its first script. */
async function recordProgress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Reflect.set(window, 'zappyoProgressSeen', seen);
    new MutationObserver(() => {
      const value = document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow');
      if (value !== null && value !== undefined && seen.at(-1) !== value) {
        seen.push(value);
      }
    }).observe(document, { attributes: true, childList: true, subtree: true });
  });
}

async function progressSeen(page: Page): Promise<number[]> {
  const seen: unknown = await page.evaluate((): unknown =>
    Reflect.get(window, 'zappyoProgressSeen'),
  );
  return Array.isArray(seen) ? seen.map(Number) : [];
}

interface OpenedGame {
  requests: Request[];
}

/** Opens the game's page on the website, with the game host routed to the test proxy. */
async function openGamePage(
  page: Page,
  game: PublishedTestGame,
  options: RouteOptions = {},
): Promise<OpenedGame> {
  await routeGameHostsToProxy(page, proxy, options);
  const requests = watchGameHostRequests(page);
  const response = await page.goto(`${WEB_TEST_ORIGIN}/games/${game.slug}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(game.title);
  return { requests };
}

/** Presses Play and waits until the game plays: its frame is shown, loading is over, Restart works. */
async function playUntilPlaying(page: Page, game: PublishedTestGame): Promise<void> {
  await pressPlay(page, game);
  await expect(gameFrame(page)).toHaveAttribute(
    'src',
    `http://${game.gameKey}.games.localhost:8080/${game.buildId}/index.html`,
  );
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Restart the game' })).toBeEnabled();
  await expect(gameFrame(page)).toBeVisible();
  await expect(page.frameLocator('iframe').locator('canvas').first()).toBeVisible();
}

test('the Canvas SDK example loads with its progress and plays, sandboxed, and goes fullscreen', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-canvas-sdk.zip');
  await recordProgress(page);
  const { requests } = await openGamePage(page, game, { slowPaths: /\/assets\// });

  // Nothing of the game is loaded before Play.
  await expect(gameFrame(page)).toHaveCount(0);
  expect(requests).toEqual([]);

  await playUntilPlaying(page, game);
  await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
  );
  // The game's own progress moved the bar before it said it was ready.
  expect((await progressSeen(page)).some((value) => value > 0 && value < 100)).toBe(true);

  const sandbox = ((await gameFrame(page).getAttribute('sandbox')) ?? '').split(/\s+/u);
  expect(sandbox).toEqual(expect.arrayContaining(['allow-scripts', 'allow-same-origin']));
  for (const token of FORBIDDEN_SANDBOX_TOKENS) {
    expect(sandbox).not.toContain(token);
  }

  await page.getByRole('button', { name: 'Play fullscreen' }).click();
  const exit = page.getByRole('button', { name: 'Exit fullscreen' });
  await expect(exit).toBeVisible();
  await exit.click();
  await expect(exit).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play fullscreen' })).toBeVisible();
});

test('the Phaser SDK example plays', async ({ page }) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-phaser-sdk.zip');
  await openGamePage(page, game);
  await playUntilPlaying(page, game);
  await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
  );
});

test('the Canvas example without the SDK plays once its page has loaded', async ({ page }) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-canvas-plain.zip');
  await openGamePage(page, game);
  await playUntilPlaying(page, game);
});

test('a game that never says it is ready times out, and Retry loads it again', async ({ page }) => {
  test.setTimeout(360_000);
  // The Canvas SDK example says hello, then waits for its images before game_ready. The game host never
  // answers them here, so the game never becomes ready.
  const game = await publishRealBuild(page, 'example-canvas-sdk.zip', {
    playerSettings: { loadingTimeoutSeconds: 5 },
  });
  const { requests } = await openGamePage(page, game, { heldPaths: /\/assets\// });
  await pressPlay(page, game);
  await expect(page.getByRole('progressbar')).toBeVisible();

  // A ready message from another origin (the page itself) is not the game's: it changes nothing.
  await page.evaluate(() => {
    window.postMessage(
      { channel: 'zappyo', version: 1, direction: 'game-to-host', type: 'game_ready', payload: {} },
      '*',
    );
  });
  const timedOut = page
    .getByRole('alert')
    .filter({ hasText: 'This game is taking too long to load.' });
  await expect(timedOut).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Restart the game' })).toBeDisabled();

  const documents = (): number =>
    requests.filter((request) => request.url().endsWith('/index.html')).length;
  const documentsBefore = documents();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect.poll(documents).toBe(documentsBefore + 1);
  await expect(timedOut).toBeVisible({ timeout: 20_000 });
});

test('a desktop-only game says so on a phone, and plays on a desktop', async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  const game = await publishRealBuild(page, 'example-canvas-plain.zip', {
    playerSettings: { isDesktopOnly: true },
  });
  const { requests } = await openGamePage(page, game);

  await expect(page.getByText('Desktop only · keyboard required')).toBeVisible();
  if (testInfo.project.use.isMobile === true) {
    // The checks run when Play is pressed (kyp/frontend/game-player.md section 7). A desktop-only game
    // plays on desktops alone, so the device check answers first.
    await pressPlay(page, game);
    const unsupported = page
      .getByRole('alert')
      .filter({ hasText: 'This game does not run on this device.' });
    await expect(unsupported).toContainText('Plays on: Desktop only · keyboard required.');
    await expect(gameFrame(page)).toHaveCount(0);
    expect(requests).toEqual([]);
  } else {
    await playUntilPlaying(page, game);
  }
});
