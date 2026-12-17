/**
 * The website in the end-to-end tests: its test address, refreshing its copy of a game after a change
 * (it caches the public game resource by tag until told, kyp/frontend/caching.md), and a published game
 * made the real way: a real build uploaded through the admin panel, processed by the worker and made live.
 */
import { randomBytes } from 'node:crypto';

import { expect, type Locator, type Page } from '@playwright/test';
import { readTestGame } from '@admin-tests/games';
import { optionalEnv, requiredEnv } from '@admin-tests/test-env';
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';

import { ADMIN_TEST_ORIGIN } from './admin-accounts';
import {
  type BuildArchive,
  buildIdOf,
  createTestGame,
  makeLive,
  markPublished,
  uploadReadyVersion,
} from './game-builds';
import {
  confirmStatusAction,
  createTestCategory,
  fillPublishRequirements,
  openPublication,
  requiredLines,
  uploadGameImage,
} from './publication';

export const WEB_TEST_PORT = 3102;
/**
 * The website's public address: the test server's, or, against servers started elsewhere (the release
 * stack, decision 0034), `E2E_WEB_ORIGIN`, set in the real environment like `E2E_ADMIN_ORIGIN`.
 */
export const WEB_TEST_ORIGIN =
  optionalEnv('E2E_WEB_ORIGIN') ?? `http://localhost:${String(WEB_TEST_PORT)}`;
/**
 * Where the website's own `/internal/` routes answer: the same server here; on the release stack the
 * website itself, because the production proxy refuses `/internal/` from outside.
 */
export const WEB_TEST_INTERNAL_URL = optionalEnv('E2E_WEB_INTERNAL_URL') ?? WEB_TEST_ORIGIN;

/**
 * Tells the website to drop its copy of the game, as the API does after a change made through it: only for
 * a game changed straight in PostgreSQL.
 */
export async function refreshGameOnWebsite(slug: string): Promise<void> {
  const response = await fetch(`${WEB_TEST_INTERNAL_URL}/internal/revalidate`, {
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

/** A game from `publishRealBuild`: also the slug of the category made for it, its only one. */
export type RealBuildGame = PublishedTestGame & { categorySlug: string };

export interface PublishOptions {
  /** Player settings to change after processing (the worker's suggestions are kept otherwise). */
  playerSettings?: Record<string, unknown>;
  /**
   * How the game is published: straight in PostgreSQL (the default, for tests about builds), or through
   * the admin panel, the way an admin does it: every publish requirement filled, then Publish on the
   * Publication tab.
   */
  publishWith?: 'database' | 'panel';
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
 * changed if asked, then published (and the website refreshed). By default it is published straight in
 * PostgreSQL (scenario 7 covers the Publish button); with `publishWith: 'panel'` the rest of what
 * publishing needs is filled in after processing, so the worker's suggested settings are kept, and the
 * game is published from the Publication tab. The signed-in admin's page is left on the Builds tab, or on
 * the Publication tab when published through the panel.
 */
export async function publishRealBuild(
  page: Page,
  fixture: BuildArchive,
  { playerSettings, publishWith = 'database' }: PublishOptions = {},
): Promise<RealBuildGame> {
  const suffix = randomBytes(3).toString('hex');
  const title = `Real Build ${suffix}`;
  const category = await createTestCategory(page, { name: `Real Builds ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await page.goto(`/games/${game.id}/builds`);
  await uploadReadyVersion(page, fixture, 1);
  await makeLive(page, title, 1);
  const buildId = await buildIdOf(page, 1);
  if (publishWith === 'panel') {
    await fillPublishRequirements(page, game.id, await uploadGameImage(page), { external: false });
  }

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

  if (publishWith === 'panel') {
    await openPublication(page, game.id);
    await expect(requiredLines(page).filter({ hasText: 'Missing' })).toHaveCount(0);
    await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
    await expect(page.getByText('Game published')).toBeVisible();
  } else {
    // Straight in PostgreSQL the API never hears of it, so the test refreshes the website itself; the
    // Publication tab's Publish refreshes it through the API (P3-PL-02).
    await markPublished(game.id);
    await refreshGameOnWebsite(game.slug);
  }
  return {
    id: game.id,
    slug: game.slug,
    gameKey: game.gameKey,
    title,
    buildId,
    categorySlug: category.slug,
  };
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
