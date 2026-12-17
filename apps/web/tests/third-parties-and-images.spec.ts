/**
 * P8-FE-03: the image and third-party audit on the key pages. Before the visitor answers the consent
 * question, a page asks no third party for anything: every request goes to our own origin or the media
 * host, and none to the game domain before Play. Every picture a page shows is at most twice the size it is
 * drawn at (in device pixels), unless it is the smallest variant the media pipeline makes, and at most one
 * picture (the largest paint) is fetched with high priority.
 *
 * The pages with a protected form (contact, register, submit a game) load the bot-check widget from
 * Cloudflare at once: the one accepted exception (decision FE-0034), checked in `bot-check.spec.ts`.
 */
import type { Page, Request } from '@playwright/test';

import { expect, test } from './support/csp-test';
import { requiredEnv } from './support/database';
import { gameDomain, refreshGame } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';
import { firstWorkingLinkPath } from './support/live-links';

/** The narrowest variant the worker makes of a picture (`w320`, kyp/frontend/performance.md section 3). */
const SMALLEST_VARIANT_WIDTH = 320;

/** Every address the page asks for from now on, until `stop` is called. */
function recordRequests(page: Page): { urls: string[]; stop: () => void } {
  const urls: string[] = [];
  const listener = (request: Request): void => {
    urls.push(request.url());
  };
  page.on('request', listener);
  return {
    urls,
    stop: () => {
      page.off('request', listener);
    },
  };
}

type DrawnPicture = { src: string; naturalWidth: number; deviceWidth: number };

/** The loaded pictures of the page (not vector images), with the width they are drawn at. */
async function drawnPictures(page: Page): Promise<DrawnPicture[]> {
  return page.locator('img').evaluateAll((images) =>
    images.flatMap((image) => {
      if (!(image instanceof HTMLImageElement) || !image.complete || image.naturalWidth === 0) {
        return [];
      }
      const drawnWidth = image.getBoundingClientRect().width;
      if (drawnWidth === 0 || /\.svg($|\?)/u.test(image.currentSrc)) {
        return [];
      }
      return [
        {
          src: image.currentSrc,
          naturalWidth: image.naturalWidth,
          deviceWidth: drawnWidth * window.devicePixelRatio,
        },
      ];
    }),
  );
}

test.describe('the key pages', () => {
  let game: TestGame;

  test.beforeAll(async () => {
    game = await createDraftGame();
    await publishGame(game);
  });

  test.afterAll(async () => {
    await removeGame(game);
  });

  test('ask no third party and not the game domain before consent and Play, with no oversized picture and one priority picture at most', async ({
    page,
    request,
    baseURL,
  }) => {
    await refreshGame(request, game.slug);
    const ownOrigins = new Set([
      baseURL ?? '',
      new URL(requiredEnv('STORAGE_MEDIA_PUBLIC_BASE_URL')).origin,
    ]);
    const gameHost = gameDomain().replace(/:\d+$/u, '');

    await page.goto('/');
    const categoryPath = await firstWorkingLinkPath(page, /^\/category\/[a-z0-9-]+$/u);
    await page.goto('/blog');
    const blogPostPath = await firstWorkingLinkPath(page, /^\/blog\/(?!category\/)[a-z0-9-]+$/u);
    const paths = [
      '/',
      '/games',
      `/games/${game.slug}`,
      '/search?q=star',
      '/blog',
      ...(categoryPath === null ? [] : [categoryPath]),
      ...(blogPostPath === null ? [] : [blogPostPath]),
    ];

    for (const path of paths) {
      const recording = recordRequests(page);
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await page.waitForLoadState('load');
      recording.stop();
      const requested = recording.urls;

      const foreign = requested.filter((url) => !ownOrigins.has(new URL(url).origin));
      expect(foreign, `${path}: requests to a third party`).toEqual([]);
      expect(
        requested.filter((url) => new URL(url).hostname.endsWith(gameHost)),
        `${path}: requests to the game domain`,
      ).toEqual([]);

      // Only the page's largest picture is asked for first; every other one waits its turn.
      expect(
        await page.locator('img[fetchpriority="high"]').count(),
        `${path}: pictures with high priority`,
      ).toBeLessThanOrEqual(1);
      for (const picture of await drawnPictures(page)) {
        const limit = Math.max(SMALLEST_VARIANT_WIDTH, 2 * picture.deviceWidth);
        expect(picture.naturalWidth, `${path}: ${picture.src}`).toBeLessThanOrEqual(limit);
      }
    }
  });
});
