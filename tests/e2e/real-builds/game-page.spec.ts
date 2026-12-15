/**
 * P2-FE-15, real-build verification (kyp/frontend/plans/phase-2-game-management.md), built with P2-AD-24 on
 * the end-to-end harness, and the website half of scenarios 13 and 14. Every game here is made the real
 * way: our example builds (P2-FE-12) uploaded through the admin panel, scanned and unpacked by the worker,
 * made live, published, and played on the website's game page from the game host: the local proxy asks the
 * API's game-origin check and serves the files from storage with the per-game headers
 * (`fixtures/game-host.ts`). Nothing about the game is answered by the test itself.
 *
 * The engine samples (decision 0023) add Three.js, PlayCanvas, Godot and a Unity WebGL build with Brotli
 * compression, with Gzip and uncompressed variants re-packed from it. The Brotli one is published through
 * the admin panel's Publish button, so one test takes a real Unity build from upload to published and
 * playing without touching code. A Unity build with the decompression fallback still waits for the owner;
 * it is listed as not verified in kyp/frontend/game-player.md section 14.
 */
import { readFileSync } from 'node:fs';

import { expect, test, type Page, type Request } from '@playwright/test';
import { godotSamplePath, unitySampleFiles, unitySamplePath } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import {
  publishedFileUrl,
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

  // On the player's start screen; the info panel under the player names it too.
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'Desktop only · keyboard required' }),
  ).toBeVisible();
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

/** The frames our sample game has drawn (its `<body data-frames>`), 0 before its first one. */
async function framesDrawn(page: Page): Promise<number> {
  const frames = await page.frameLocator('iframe').locator('body').getAttribute('data-frames');
  return Number(frames ?? 0);
}

/** Whether this browser can make the WebGL context a game needs, as the player's own check asks
 * (`checks/environment.ts`). */
async function browserHasWebGl(page: Page, level: WebGlLevel): Promise<boolean> {
  return page.evaluate((needed) => {
    const canvas = document.createElement('canvas');
    return (
      canvas.getContext('webgl2') !== null ||
      (needed === 'webgl' && canvas.getContext('webgl') !== null)
    );
  }, level);
}

type WebGlLevel = 'webgl' | 'webgl2';

/** The player's message when the browser lacks the WebGL a game needs (Unity always needs WebGL 2). */
const NO_WEBGL_MESSAGE: Record<WebGlLevel, string> = {
  webgl: 'Your browser does not support WebGL.',
  webgl2: 'Your browser does not support WebGL 2.',
};

/**
 * Plays a WebGL game. A browser without WebGL (headless Firefox in the development sandbox has none) must
 * get the player's message instead of the game; the test then checks that and stops as skipped, so it never
 * reports a game it did not play.
 */
async function playWebGlGame(
  page: Page,
  game: PublishedTestGame,
  level: WebGlLevel = 'webgl',
): Promise<void> {
  if (!(await browserHasWebGl(page, level))) {
    await pressPlay(page, game);
    await expect(
      page.getByRole('alert').filter({ hasText: NO_WEBGL_MESSAGE[level] }),
    ).toBeVisible();
    await expect(gameFrame(page)).toHaveCount(0);
    test.skip(
      true,
      'This browser has no WebGL here; the player said so instead of loading the game.',
    );
  }
  await playUntilPlaying(page, game);
}

// Open-source engine samples (tests/fixtures/samples/README.md, P2-PL-06).
for (const [engine, fixture] of [
  ['Three.js', 'sample-threejs-cubes.zip'],
  ['PlayCanvas', 'sample-playcanvas-orbs.zip'],
] as const) {
  test(`the ${engine} sample plays and keeps drawing`, async ({ page }) => {
    test.setTimeout(360_000);
    const game = await publishRealBuild(page, fixture);
    await openGamePage(page, game);
    await playWebGlGame(page, game);
    // WebGL works in the sandboxed frame: the engine draws frame after frame.
    await expect.poll(() => framesDrawn(page), { timeout: 30_000 }).toBeGreaterThan(30);
  });
}

test('the Godot sample (the official Pong demo, exported by Godot) starts its engine and plays', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const archive = { name: 'godot-pong.zip', buffer: readFileSync(godotSamplePath()) };
  const game = await publishRealBuild(page, archive);
  const consoleLines: string[] = [];
  page.on('console', (message) => consoleLines.push(message.text()));
  await openGamePage(page, game);
  await playWebGlGame(page, game);
  // The engine prints its version once the WebAssembly has started and the game pack is loaded.
  await expect
    .poll(() => consoleLines.some((line) => line.startsWith('Godot Engine v4.')), {
      timeout: 60_000,
    })
    .toBe(true);
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#status')).toBeHidden();
  await expect(frame.locator('#status-notice')).toBeHidden();
  await expect(frame.locator('canvas#canvas')).toBeVisible();
});

// The Unity sample (decision 0023): the published Unity 6 build with Brotli files, and its Gzip and
// uncompressed variants re-packed from it. The Brotli one is published with the panel's Publish button: the
// whole way an admin takes a Unity build, from upload to published and playing (the phase's exit criterion).
for (const [compression, encoding, publishWith] of [
  ['brotli', 'br', 'panel'],
  ['gzip', 'gzip', 'database'],
  ['uncompressed', undefined, 'database'],
] as const) {
  const how = publishWith === 'panel' ? ', published through the admin panel,' : '';
  test(`the Unity WebGL sample (${compression})${how} loads its engine and plays`, async ({
    page,
  }) => {
    test.setTimeout(360_000);
    const files = unitySampleFiles(compression);
    const archive = {
      name: `unity-loading-test-${compression}.zip`,
      buffer: readFileSync(unitySamplePath(compression)),
    };
    const game = await publishRealBuild(page, archive, { publishWith });
    const consoleLines: string[] = [];
    page.on('console', (message) => consoleLines.push(message.text()));
    const { requests } = await openGamePage(page, game);
    await playWebGlGame(page, game, 'webgl2');
    // The sample's own page marks its loading screen finished once `createUnityInstance` has started the
    // engine: the WebAssembly, framework and data files were all fetched, unpacked by the browser and run.
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('#unity-loading-container')).toHaveClass(/\bfinished\b/u, {
      timeout: 90_000,
    });
    await expect(frame.locator('canvas#unity-canvas')).toBeVisible();
    // Unity's loader warns when it has to compile the WebAssembly without streaming (a wrong content type or
    // encoding) and when a file arrives still compressed or compressed twice; none of that happened.
    expect(
      consoleLines.filter((line) =>
        /streaming compil|wasm streaming compile failed|double-compress|Malformed|Unable to parse/iu.test(
          line,
        ),
      ),
    ).toEqual([]);

    // Each compressed file came from the game host with its `Content-Encoding` and the type of what is
    // inside (kyp/backend/game-pipeline.md section 10), so the browser unpacked it and Unity's loader did not
    // have to (the sample has no decompression fallback: it stops with an error otherwise); uncompressed
    // files come with none. (The sample's page also preloads `Build//….data…`, a typo in its template; that
    // hint finds nothing and Unity loads the file from its real address.)
    for (const path of [files.framework, files.data, files.wasm]) {
      const url = publishedFileUrl(game.gameKey, game.buildId, path).href;
      const request = requests.find((sent) => sent.url() === url);
      const response = await request?.response();
      expect({
        url,
        status: response?.status(),
        encoding: response?.headers()['content-encoding'],
      }).toEqual({ url, status: 200, encoding });
    }
  });
}
