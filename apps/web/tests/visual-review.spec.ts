/**
 * P3-FE-18: the visual and state review. Screenshots and axe, in both themes, of the states the other page
 * tests do not draw: the game page's player before and after Play, the empty favorites page and a search with
 * no results. Home and category have theirs in home.spec.ts and category.spec.ts. A list page whose API call
 * fails shows the error state, and "Try again" loads it.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './support/csp-test';
import { withClient } from './support/database';
import { refreshGame, requireExample, serveExample } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';

/** The one project these tests run in: they share the game they make. */
const ONLY_PROJECT = 'Desktop Chromium';

const THEMES = ['dark', 'light'] as const;

/** The favorites the device keeps (features/favorites/lib/favorites-storage.ts). */
const FAVORITES_KEY = 'zappyo:favorites:v1';

let game: TestGame | undefined;

function theGame(): TestGame {
  if (game === undefined) {
    throw new Error('The test game was not made.');
  }
  return game;
}

async function open(page: Page, path: string, theme: (typeof THEMES)[number]): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await page.evaluate((name) => {
    document.documentElement.dataset.theme = name;
  }, theme);
  await page.evaluate(() => document.fonts.ready);
}

/** The player: the stage and the action bar under it. */
function player(page: Page): Locator {
  return page
    .locator('div.overflow-hidden.rounded-2xl')
    .filter({ has: page.getByRole('button', { name: 'Restart the game' }) });
}

async function expectNoViolations(page: Page): Promise<void> {
  // The game's own page is not ours to check.
  const results = await new AxeBuilder({ page }).exclude('iframe').analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

test.describe('the visual and state review', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    requireExample();
    game = await createDraftGame();
    // A fixed title, so the screenshots do not change with the random suffix.
    await withClient(async (client) => {
      await client.query(`update games set title = 'Star Catcher' where id = $1`, [
        theGame().gameId,
      ]);
    });
    await publishGame(theGame());
  });

  test.afterAll(async () => {
    if (game !== undefined) {
      await removeGame(game);
    }
  });

  for (const theme of THEMES) {
    test(`the game page's player looks as approved before and after Play in the ${theme} theme`, async ({
      page,
      request,
      baseURL,
    }) => {
      await refreshGame(request, theGame().slug);
      await serveExample(page, theGame(), new URL(baseURL ?? '').origin);
      await open(page, `/games/${theGame().slug}`, theme);

      await expect(player(page)).toHaveScreenshot(`player-idle-${theme}.png`);
      await expectNoViolations(page);

      await page.getByRole('button', { name: 'Play Star Catcher' }).click();
      await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
        'data-game-state',
        'ready',
      );
      // The game draws what it likes; the frame around it and the action bar are ours.
      await expect(player(page)).toHaveScreenshot(`player-playing-${theme}.png`, {
        mask: [page.locator('iframe')],
      });
      await expectNoViolations(page);
    });

    test(`the empty favorites page looks as approved in the ${theme} theme`, async ({ page }) => {
      await open(page, '/favorites', theme);
      await expect(page.getByRole('heading', { name: 'No favorites yet' })).toBeVisible();
      await expect(page.getByRole('main')).toHaveScreenshot(`favorites-empty-${theme}.png`);
      await expectNoViolations(page);
    });

    test(`a search with no results looks as approved in the ${theme} theme`, async ({ page }) => {
      await open(page, '/search?q=nothing-is-called-this', theme);
      await expect(page.getByRole('heading', { name: 'No games match that search' })).toBeVisible();
      await expect(page.getByRole('main')).toHaveScreenshot(`search-empty-${theme}.png`);
      await expectNoViolations(page);
    });
  }

  test('the favicons made from the owner’s icon are linked from every page and served', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    const icon = page.locator('head link[rel="icon"][type="image/png"][sizes="32x32"]');
    await expect(icon).toHaveAttribute('href', '/icon.png');
    const appleIcon = page.locator('head link[rel="apple-touch-icon"]');
    await expect(appleIcon).toHaveAttribute('sizes', '180x180');

    const favicon = await request.get('/favicon.ico');
    expect(favicon.status()).toBe(200);
    expect(favicon.headers()['content-type']).toBe('image/x-icon');
    for (const link of [icon, appleIcon]) {
      const response = await request.get((await link.getAttribute('href')) ?? '');
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toBe('image/png');
    }
  });

  test('a list page whose API call fails shows the error state, and Try again loads it', async ({
    page,
  }) => {
    await page.route('**/v1/games/lookup', (route) =>
      route.fulfill({ status: 503, body: 'Service unavailable' }),
    );
    await page.goto('/favorites');
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [FAVORITES_KEY, JSON.stringify([theGame().slug])] as const,
    );
    await page.reload();

    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { name: 'We could not load your favorites' }),
    ).toBeVisible();
    await expect(main.getByRole('link', { name: /Star Catcher/ })).toHaveCount(0);

    await page.unroute('**/v1/games/lookup');
    await main.getByRole('button', { name: 'Try again' }).click();
    await expect(main.getByRole('link', { name: /Star Catcher/ }).first()).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'We could not load your favorites' }),
    ).toHaveCount(0);
  });
});
