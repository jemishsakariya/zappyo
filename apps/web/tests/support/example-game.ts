/**
 * Test helpers that play a game for real without a build in storage (P2-FE-13): the game's address on the
 * game domain is answered with the Canvas SDK example (`packages/game-sdk/dist/examples/canvas-sdk`), which
 * reaches the ready screen like any SDK game. Used by the game page and recently played tests.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

import { revalidateSecret } from './backend-state';
import type { TestGame } from './game-state';

const EXAMPLE_FOLDER = path.join(
  import.meta.dirname,
  '../../../../packages/game-sdk/dist/examples/canvas-sdk',
);
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export function gameDomain(): string {
  // eslint-disable-next-line no-restricted-properties -- the test reads the .env the website started with
  const value = process.env['GAME_DOMAIN'];
  if (value === undefined || value === '') {
    throw new Error('GAME_DOMAIN must be set for this test (see .env.example).');
  }
  return value;
}

/** Makes the website's cached copy of the game stale, so the next visit reads the API again. */
export async function refreshGame(request: APIRequestContext, slug: string): Promise<void> {
  const response = await request.post('/internal/revalidate', {
    data: { tags: [`game:${slug}`] },
    headers: { [REVALIDATE_SECRET_HEADER]: revalidateSecret() },
  });
  expect(response.status()).toBe(200);
}

/** How the game's address answers, beyond the example's files. */
export interface ServeOptions {
  /**
   * Answers as the game domain answers a cross-origin isolated game (FE-0035): its own
   * `Cross-Origin-Embedder-Policy`, and a `Cross-Origin-Resource-Policy` that lets the isolated game page
   * embed it.
   */
  readonly isolated?: boolean;
}

const ISOLATED_GAME_HEADERS: Readonly<Record<string, string>> = {
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'cross-origin',
};

/** Answers the game's address with the Canvas SDK example; returns the paths the frame asked for. */
export async function serveExample(
  page: Page,
  game: TestGame,
  siteOrigin: string,
  options: ServeOptions = {},
): Promise<string[]> {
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
        ...(options.isolated === true ? ISOLATED_GAME_HEADERS : {}),
      },
    });
  });
  return requested;
}

/** Stops a run early, with the fix, when the example was not built. */
export function requireExample(): void {
  if (!existsSync(EXAMPLE_FOLDER)) {
    throw new Error('Build the examples first: pnpm --filter @zappyo/game-sdk build');
  }
}
