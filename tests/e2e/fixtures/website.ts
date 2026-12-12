/**
 * The website in the end-to-end tests: its test address, refreshing its copy of a game after a change
 * (it caches the public game resource by tag until told, kyp/frontend/caching.md), and a published game
 * made the real way: a real build uploaded through the admin panel, processed by the worker and made live.
 */
import { randomBytes } from 'node:crypto';

import { expect, type Locator, type Page } from '@playwright/test';
import { readTestGame } from '@admin-tests/games';
import { requiredEnv } from '@admin-tests/test-env';
import type { FixtureName } from '@zappyo/test-fixtures';
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';

import { ADMIN_TEST_ORIGIN } from './admin-accounts';
import {
  buildIdOf,
  createTestGame,
  makeLive,
  markPublished,
  uploadReadyVersion,
} from './game-builds';
import { createTestCategory } from './publication';

export const WEB_TEST_PORT = 3102;
export const WEB_TEST_ORIGIN = `http://localhost:${String(WEB_TEST_PORT)}`;

/** Tells the website to drop its copy of the game, as the API will after a publish (Phase 3). */
export async function refreshGameOnWebsite(slug: string): Promise<void> {
  const response = await fetch(`${WEB_TEST_ORIGIN}/internal/revalidate`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [REVALIDATE_SECRET_HEADER]: requiredEnv('REVALIDATE_SECRET'),
    },
    body: JSON.stringify({ tags: [`game:${slug}`] }),
  });
  expect(response.status).toBe(200);
}

export interface PublishedTestGame {
  id: string;
  slug: string;
  gameKey: string;
  title: string;
  buildId: string;
}

export interface PublishOptions {
  /** Player settings to change after processing (the worker's suggestions are kept otherwise). */
  playerSettings?: Record<string, unknown>;
}

async function csrfHeaders(page: Page): Promise<Record<string, string>> {
  const session: unknown = await (await page.request.get('/api/v1/admin/auth/session')).json();
  const data: unknown =
    typeof session === 'object' && session !== null ? Reflect.get(session, 'data') : null;
  const token: unknown =
    typeof data === 'object' && data !== null ? Reflect.get(data, 'csrfToken') : null;
  if (typeof token !== 'string') {
    throw new Error('No CSRF token in the session.');
  }
  return { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': token };
}

/**
 * A published game playing a real build: made in a new category through the API, the build uploaded on its
 * Builds tab, processed by the real worker and made live, every device supported, the player settings
 * changed if asked, then published (straight in PostgreSQL: scenario 7 covers the Publish button) and
 * refreshed on the website. The signed-in admin's page is left on the Builds tab.
 */
export async function publishRealBuild(
  page: Page,
  fixture: FixtureName,
  { playerSettings }: PublishOptions = {},
): Promise<PublishedTestGame> {
  const suffix = randomBytes(3).toString('hex');
  const title = `Real Build ${suffix}`;
  const category = await createTestCategory(page, { name: `Real Builds ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await page.goto(`/games/${game.id}/builds`);
  await uploadReadyVersion(page, fixture, 1);
  await makeLive(page, title, 1);
  const buildId = await buildIdOf(page, 1);

  const headers = await csrfHeaders(page);
  const devices = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers,
    data: {
      supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
      updatedAt: (await readTestGame(page, game.id)).updatedAt,
    },
  });
  expect(devices.status()).toBe(200);
  if (playerSettings !== undefined) {
    const current = await page.request.get(`/api/v1/admin/games/${game.id}/runtime-config`);
    expect(current.status()).toBe(200);
    const body: unknown = await current.json();
    const data: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : {};
    const saved = await page.request.put(`/api/v1/admin/games/${game.id}/runtime-config`, {
      headers,
      data: { ...(typeof data === 'object' && data !== null ? data : {}), ...playerSettings },
    });
    expect(saved.status(), await saved.text()).toBe(200);
  }

  await markPublished(game.id);
  await refreshGameOnWebsite(game.slug);
  return { id: game.id, slug: game.slug, gameKey: game.gameKey, title, buildId };
}

/** The game page's Play button. */
export function playButton(page: Page, game: PublishedTestGame): Locator {
  return page.getByRole('button', { name: `Play ${game.title}` });
}

/**
 * Presses the game page's Play. The page is drawn on the server, and a press that lands before React has
 * taken the page over does nothing (seen on the phone WebKit project), so it presses again until Play has
 * gone: the player has moved on to its checks.
 */
export async function pressPlay(page: Page, game: PublishedTestGame): Promise<void> {
  const play = playButton(page, game);
  await expect(async () => {
    if (await play.isVisible()) {
      await play.click({ timeout: 2_000 });
    }
    await expect(play).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** The game's frame on the game page. */
export function gameFrame(page: Page): Locator {
  return page.locator('iframe');
}
