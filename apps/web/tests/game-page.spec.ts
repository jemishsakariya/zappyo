/**
 * P2-FE-13: the minimal game page on the real website and API. A game becomes public when it is published
 * and the website's copy is refreshed (`game:{slug}`); drafts and unknown slugs answer 404. Play starts the
 * real player: the game's address on the game domain is answered here with the Canvas SDK example
 * (`packages/game-sdk/dist/examples/canvas-sdk`), so the page goes from Play to a game that is playing. The
 * real upload, processing and serving through the proxy are P2-FE-15's.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { revalidateSecret } from './support/backend-state';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';

const EXAMPLE_FOLDER = path.join(
  import.meta.dirname,
  '../../../packages/game-sdk/dist/examples/canvas-sdk',
);
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function gameDomain(): string {
  // eslint-disable-next-line no-restricted-properties -- the test reads the .env the website started with
  const value = process.env['GAME_DOMAIN'];
  if (value === undefined || value === '') {
    throw new Error('GAME_DOMAIN must be set for this test (see .env.example).');
  }
  return value;
}

async function refreshGame(request: APIRequestContext, slug: string): Promise<void> {
  const response = await request.post('/internal/revalidate', {
    data: { tags: [`game:${slug}`] },
    headers: { [REVALIDATE_SECRET_HEADER]: revalidateSecret() },
  });
  expect(response.status()).toBe(200);
}

/** Answers the game's address with the Canvas SDK example; returns the paths the frame asked for. */
async function serveExample(page: Page, game: TestGame, siteOrigin: string): Promise<string[]> {
  const requested: string[] = [];
  await page.route(`http://${game.gameKey}.${gameDomain()}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    requested.push(pathname);
    const prefix = `/${game.buildId}/`;
    const file = path.join(EXAMPLE_FOLDER, pathname.slice(prefix.length));
    if (!pathname.startsWith(prefix) || !file.startsWith(EXAMPLE_FOLDER) || !existsSync(file)) {
      return route.fulfill({ status: 404, body: 'Not found' });
    }
    return route.fulfill({
      body: readFileSync(file),
      contentType: CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      headers: {
        'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors ${siteOrigin}`,
      },
    });
  });
  return requested;
}

test.beforeAll(() => {
  if (!existsSync(EXAMPLE_FOLDER)) {
    throw new Error('Build the examples first: pnpm --filter @zappyo/game-sdk build');
  }
});

test('an unknown slug and a value that is not a slug answer 404', async ({ page }) => {
  for (const url of ['/games/no-such-game-here', '/games/Not%20A%20Slug']) {
    const response = await page.goto(url);
    expect(response?.status(), url).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("We couldn't find that page");
  }
});

test.describe('a game', () => {
  let game: TestGame;

  test.beforeEach(async () => {
    game = await createDraftGame();
  });

  test.afterEach(async () => {
    await removeGame(game);
  });

  test('is 404 as a draft and appears once published and refreshed', async ({ page, request }) => {
    const url = `/games/${game.slug}`;
    expect((await page.goto(url))?.status()).toBe(404);

    await publishGame(game);
    await refreshGame(request, game.slug);
    expect((await page.goto(url))?.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(game.title);
    await expect(page.getByText('Catch the falling stars.')).toBeVisible();
    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(breadcrumb).toContainText(game.categoryName);
    await expect(page.getByRole('button', { name: `Play ${game.title}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restart the game' })).toBeDisabled();
    await expect(page).toHaveTitle(new RegExp(game.title));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    // The game is never downloaded before Play.
    await expect(page.locator('iframe')).toHaveCount(0);
  });

  test('plays after Play, and Restart loads it again', async ({ page, request, baseURL }) => {
    await publishGame(game);
    await refreshGame(request, game.slug);
    const requested = await serveExample(page, game, new URL(baseURL ?? '').origin);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(`/games/${game.slug}`);
    expect(requested).toEqual([]);
    await page.getByRole('button', { name: `Play ${game.title}` }).click();

    const frame = page.locator('iframe');
    await expect(frame).toHaveAttribute(
      'src',
      `http://${game.gameKey}.${gameDomain()}/${game.buildId}/index.html`,
    );
    const gameState = page.frameLocator('iframe').locator('html');
    await expect(gameState).toHaveAttribute('data-game-state', 'ready');
    const restart = page.getByRole('button', { name: 'Restart the game' });
    await expect(restart).toBeEnabled();

    await restart.click();
    await expect(gameState).toHaveAttribute('data-game-state', 'ready');
    await expect(restart).toBeEnabled();
    expect(requested.filter((pathname) => pathname.endsWith('/index.html'))).toHaveLength(2);
    expect(errors).toEqual([]);
  });
});
