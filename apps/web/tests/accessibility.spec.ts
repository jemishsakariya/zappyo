/**
 * P8-FE-04: the automatic half of the accessibility review. axe checks every page type of the website, in
 * both themes, on the whole page (the shell too, not only `main`), and the main flows work with the
 * keyboard alone: find a game, open it, add it to the favorites and play it. The manual half (screen
 * readers, 200% zoom, a person's keyboard pass) is a checklist in kyp/frontend/testing.md section 5.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { fakeBotCheck } from './support/bot-check-fake';
import { expect, test } from './support/csp-test';
import { refreshGame, requireExample, serveExample } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';
import { firstWorkingLinkPath } from './support/live-links';

const THEMES = ['light', 'dark'] as const;

/** The pages of every type that need no data of their own. */
const FIXED_PAGES = [
  '/',
  '/games',
  '/new-games',
  '/popular-games',
  '/trending-games',
  '/search?q=star',
  '/search?q=qqqzzzxxx',
  '/favorites',
  '/recently-played',
  '/blog',
  '/faq',
  '/contact-us',
  '/submit-game',
  '/login',
  '/register',
  '/forgot-password',
  '/a-page-that-does-not-exist',
] as const;

/** Every axe finding on the whole page but a game's own frame, as `rule: help (page)`. */
async function violationsOn(page: Page, path: string): Promise<string[]> {
  const results = await new AxeBuilder({ page }).exclude('iframe').analyze();
  return results.violations.map((violation) => `${violation.id}: ${violation.help} (${path})`);
}

let game: TestGame | undefined;

function theGame(): TestGame {
  if (game === undefined) {
    throw new Error('The test game was not made.');
  }
  return game;
}

test.beforeAll(async () => {
  requireExample();
  game = await createDraftGame();
  await publishGame(game);
});

test.afterAll(async () => {
  if (game !== undefined) {
    await removeGame(game);
  }
});

for (const theme of THEMES) {
  test(`every page type passes axe in the ${theme} theme`, async ({ page, request }) => {
    test.slow();
    // The pages with a protected form load the bot-check widget: answered here, never by Cloudflare.
    const reachedCloudflare = await fakeBotCheck(page, 'pass');
    await refreshGame(request, theGame().slug);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:theme:v1', name);
    }, theme);

    await page.goto('/');
    const discovered = [
      await firstWorkingLinkPath(page, /^\/category\/[a-z0-9-]+$/u),
      await firstWorkingLinkPath(page, /^\/(tag|collection)\/[a-z0-9-]+$/u),
    ];
    await page.goto('/blog');
    discovered.push(
      await firstWorkingLinkPath(page, /^\/blog\/(?!category\/)[a-z0-9-]+$/u),
      await firstWorkingLinkPath(page, /^\/blog\/category\/[a-z0-9-]+$/u),
    );
    // A page of the CMS, linked from the footer (about, privacy and the like).
    discovered.push(
      await firstWorkingLinkPath(
        page,
        /^\/(?!games|category|blog|search|favorites|recently-played|faq|contact-us|submit-game|login|register|account)[a-z0-9-]+$/u,
      ),
    );
    const paths = [
      ...FIXED_PAGES,
      `/games/${theGame().slug}`,
      ...discovered.filter((path): path is string => path !== null),
    ];

    const violations: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator('html'), path).toHaveAttribute('data-theme', theme);
      violations.push(...(await violationsOn(page, path)));
    }
    expect(violations).toEqual([]);
    expect(reachedCloudflare).toEqual([]);
  });
}

test.describe('with the keyboard alone', () => {
  test.skip(({ isMobile }) => isMobile, 'Phones have no Tab key.');

  test('a visitor finds a game, opens it, adds it to the favorites and plays it', async ({
    page,
    request,
    baseURL,
  }) => {
    const testGame = theGame();
    await refreshGame(request, testGame.slug);
    await serveExample(page, testGame, baseURL ?? '');

    // Search from the header, by keyboard: Tab to the search box, type, Enter.
    await page.goto('/');
    const searchBox = page.getByRole('searchbox').first();
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press('Tab');
      if (await searchBox.evaluate((element) => element === document.activeElement)) {
        break;
      }
    }
    await expect(searchBox).toBeFocused();
    await page.keyboard.type(testGame.title);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=/u);

    // Open the game from the results with Enter.
    const gameLink = page.getByRole('main').getByRole('link', { name: testGame.title }).first();
    await gameLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/games/${testGame.slug}`);

    // The favorite button answers Space, and says so.
    const favorite = page.getByRole('button', { name: 'Add to favorites' });
    await expect(favorite).toBeEnabled();
    await favorite.focus();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Play answers Enter, and the game starts in its frame.
    const play = page.getByRole('button', { name: `Play ${testGame.title}` });
    await play.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('iframe')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Restart the game' })).toBeEnabled();
  });
});
