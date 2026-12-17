/**
 * P2-FE-12: the SDK example games (`packages/game-sdk/examples`, built into `dist/examples` by the
 * package build) run inside the real player in a real browser. The page is the player harness
 * (`support/player-harness.ts`, the real `createPlayerController`), on its own origin; each game is
 * served on a game host of its own origin, with a policy at least as strict as the game header's
 * (`apps/api/src/modules/game-builds/game-document-headers.ts`), but without `'unsafe-inline'` scripts, so
 * the examples stay usable under the strictest policy a developer may set. Both origins are answered by
 * the test itself (`page.route`); nothing goes to the network.
 *
 * The real upload, processing and serving of these builds is P2-FE-15's.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { type Page } from '@playwright/test';
import type { FrameHosting, PlayableGame } from '@zappyo/game-adapters';
import { build } from 'esbuild';

import { expect, test } from '../support/csp-test';

const SITE_ORIGIN = 'http://site.test';
const HOSTING: FrameHosting = {
  gameDomain: 'games.test',
  protocol: 'http',
  siteOrigin: SITE_ORIGIN,
};
const GAME_KEY = 'g7k2m9xq4';
const BUILD_ID = '0f8b6a52-3c1d-4e7f-9a2b-5c6d7e8f9a0b';
const GAME_ORIGIN = `http://${GAME_KEY}.games.test`;
const EXAMPLES_FOLDER = path.join(
  import.meta.dirname,
  '../../../../packages/game-sdk/dist/examples',
);

const HTML = 'text/html; charset=utf-8';
const JAVASCRIPT = 'text/javascript; charset=utf-8';
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': HTML,
  '.js': JAVASCRIPT,
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const GAME_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  `frame-ancestors ${SITE_ORIGIN}`,
].join('; ');

const EVERY_FEATURE: PlayableGame['capabilities'] = [
  'LIFECYCLE',
  'ADS_INTERSTITIAL',
  'ADS_REWARDED',
  'PROGRESS',
];

function gameOf(engine: 'HTML5' | 'PHASER'): PlayableGame {
  return {
    title: 'Star Catcher',
    gameKey: GAME_KEY,
    buildId: BUILD_ID,
    entryPoint: 'index.html',
    runtimeParameters: {},
    orientation: 'ANY',
    isFullscreenAllowed: true,
    permissions: [],
    sandboxFlags: [],
    isCrossOriginIsolated: false,
    engine,
    integrationMethod: 'ZIP_UPLOAD',
    supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
    requiresKeyboard: false,
    requiresWebGL: false,
    capabilities: EVERY_FEATURE,
    loadingTimeoutSeconds: 30,
    minMemoryMb: null,
    aspectRatio: '3:2',
    iconUrl: null,
    artworkUrl: null,
  };
}

let harnessScript = '';

test.beforeAll(async () => {
  if (!existsSync(EXAMPLES_FOLDER)) {
    throw new Error('Build the examples first: pnpm --filter @zappyo/game-sdk build');
  }
  const result = await build({
    entryPoints: [path.join(import.meta.dirname, 'support/player-harness.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  harnessScript = result.outputFiles[0]?.text ?? '';
});

/**
 * Firefox does not know some features of the frame's `allow` list (`autoplay`) and warns that it skips
 * them: the other browsers use them, and skipping one changes nothing (P8-FE-05).
 */
const SKIPPED_FEATURE_WARNING = /Skipping unsupported feature name/u;

/** Opens the harness with one example on the game host; returns the errors the pages log. */
async function openExample(page: Page, example: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (
      (message.type() === 'error' || /policy/i.test(text)) &&
      !SKIPPED_FEATURE_WARNING.test(text)
    ) {
      errors.push(text);
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${SITE_ORIGIN}/**`, (route) => {
    const isScript = new URL(route.request().url()).pathname === '/harness.js';
    return route.fulfill(
      isScript
        ? { body: harnessScript, contentType: JAVASCRIPT }
        : {
            body: '<!doctype html><html lang="en"><head><title>Player</title><script src="/harness.js"></script></head><body></body></html>',
            contentType: HTML,
          },
    );
  });
  await page.route(`${GAME_ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const relative = pathname.startsWith(`/${BUILD_ID}/`)
      ? pathname.slice(BUILD_ID.length + 2)
      : '';
    const file = path.join(EXAMPLES_FOLDER, example, relative);
    if (
      relative === '' ||
      !file.startsWith(path.join(EXAMPLES_FOLDER, example)) ||
      !existsSync(file)
    ) {
      return route.fulfill({ status: 404, body: 'Not found' });
    }
    return route.fulfill({
      body: readFileSync(file),
      contentType: CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      headers: { 'content-security-policy': GAME_POLICY },
    });
  });
  await page.goto(`${SITE_ORIGIN}/`);
  return errors;
}

async function startPlayer(page: Page, game: PlayableGame): Promise<void> {
  await page.evaluate(
    ([playable, hosting]) => {
      window.zappyoHarness?.start(playable, hosting);
      window.zappyoHarness?.play();
    },
    [game, HOSTING] as const,
  );
}

async function playerState(page: Page): Promise<string | undefined> {
  return page.evaluate(() => window.zappyoHarness?.view().state);
}

async function messages(page: Page): Promise<string[]> {
  return page.evaluate(() => window.zappyoHarness?.messages() ?? []);
}

const EXAMPLES = [
  { name: 'canvas-sdk', engine: 'HTML5', usesSdk: true },
  { name: 'canvas-plain', engine: 'HTML5', usesSdk: false },
  { name: 'phaser-sdk', engine: 'PHASER', usesSdk: true },
  { name: 'phaser-plain', engine: 'PHASER', usesSdk: false },
] as const;

for (const example of EXAMPLES) {
  test(`${example.name} plays inside the player`, async ({ page }) => {
    const errors = await openExample(page, example.name);
    await startPlayer(page, gameOf(example.engine));
    await expect.poll(() => playerState(page)).toBe('playing');

    const game = page.frameLocator('iframe');
    await expect(game.locator('html')).toHaveAttribute('data-game-state', 'ready');
    await game.locator('canvas').click();
    await expect(game.locator('html')).toHaveAttribute('data-game-state', 'playing');

    if (example.usesSdk) {
      // Ready came from the game (game_ready), after its real loading progress.
      await expect.poll(() => messages(page)).toContain('game_started');
      const received = await messages(page);
      expect(received.slice(0, 1)).toEqual(['sdk_hello']);
      expect(received).toContain('loading_progress');
      expect(received.indexOf('game_ready')).toBeGreaterThan(
        received.lastIndexOf('loading_progress'),
      );
      // The player refuses saved progress for now; the game still loaded.
      expect(received).toContain('progress_load');
      expect(await page.evaluate(() => window.zappyoHarness?.view().progress)).toBe(100);
    } else {
      // Ready came from the page's load event; the game sent nothing.
      expect(await messages(page)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test('canvas-sdk reports the end of a round and plays again after the refused ad', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openExample(page, 'canvas-sdk');
  await startPlayer(page, gameOf('HTML5'));
  await expect.poll(() => playerState(page)).toBe('playing');
  const game = page.frameLocator('iframe');
  const canvas = game.locator('canvas');
  await expect(game.locator('html')).toHaveAttribute('data-game-state', 'ready');
  // Start at the far left edge: most stars fall past the basket, so the round ends soon.
  await canvas.click({ position: { x: 2, y: 160 } });
  await expect(game.locator('html')).toHaveAttribute('data-game-state', 'over', {
    timeout: 60_000,
  });
  await expect.poll(() => messages(page)).toContain('game_over');

  await canvas.click({ position: { x: 2, y: 160 } });
  await expect(game.locator('html')).toHaveAttribute('data-game-state', 'playing');
  const received = await messages(page);
  expect(received).toContain('ad_request');
  expect(received.filter((type) => type === 'game_started')).toHaveLength(2);
});
