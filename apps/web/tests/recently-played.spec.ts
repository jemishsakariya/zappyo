/**
 * P3-FE-11: recently played, kept on the device. A game joins the list when it reaches its ready screen
 * after Play, not when its page opens; it then comes first on `/recently-played`. The game is played for real
 * with the Canvas SDK example (`support/example-game.ts`). The homepage's "Continue playing" strip reads the
 * same list; `home.spec.ts` checks it, because only that file may give the shared homepage a layout.
 */
import { type Locator, type Page } from '@playwright/test';
import { z } from 'zod';

import { expect, test } from './support/csp-test';
import { refreshGame, requireExample, serveExample } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';

/** The one project these tests run in: one visit plays a real game. */
const ONLY_PROJECT = 'Desktop Chromium';

const STORAGE_KEY = 'zappyo:recently-played:v1';

const StoredPlaysSchema = z.array(z.object({ slug: z.string() }));

/** The slugs the device keeps, newest first. */
async function storedSlugs(page: Page): Promise<string[]> {
  const text = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  if (text === null) {
    return [];
  }
  return StoredPlaysSchema.parse(JSON.parse(text)).map((play) => play.slug);
}

/** The game links inside a part of the page, by slug, in order. */
async function gameSlugsIn(scope: Locator): Promise<string[]> {
  const hrefs = await scope
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return hrefs.map((href) => href.replace('/games/', ''));
}

test.describe('recently played', () => {
  let played: TestGame;
  let earlier: TestGame;
  const made: TestGame[] = [];

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    requireExample();
    played = await createDraftGame();
    made.push(played);
    earlier = await createDraftGame();
    made.push(earlier);
    await publishGame(played);
    await publishGame(earlier);
  });

  test.afterEach(async () => {
    await Promise.all(made.splice(0).map((game) => removeGame(game)));
  });

  test('a game joins the list after Play, not when its page opens, and comes first on the page', async ({
    page,
    request,
    baseURL,
  }) => {
    await refreshGame(request, played.slug);
    await serveExample(page, played, new URL(baseURL ?? '').origin);

    await page.goto('/recently-played');
    await expect(page.getByRole('heading', { name: 'Nothing played yet' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

    // An earlier visit played another game.
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [
        STORAGE_KEY,
        JSON.stringify([{ slug: earlier.slug, playedAt: '2026-12-01T10:00:00.000Z' }]),
      ] as const,
    );

    // Opening the page is not playing.
    await page.goto(`/games/${played.slug}`);
    await expect(page.getByRole('button', { name: `Play ${played.title}` })).toBeVisible();
    expect(await storedSlugs(page)).toEqual([earlier.slug]);

    await page.getByRole('button', { name: `Play ${played.title}` }).click();
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
    await expect.poll(() => storedSlugs(page)).toEqual([played.slug, earlier.slug]);

    await page.goto('/recently-played');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recently Played');
    const cards = page
      .getByRole('main')
      .locator('li')
      .filter({ has: page.locator('a[href^="/games/"]') });
    await expect(cards.first()).toContainText(played.title);
    expect((await gameSlugsIn(cards)).slice(0, 2)).toEqual([played.slug, earlier.slug]);
  });
});
