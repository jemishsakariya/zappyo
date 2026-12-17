/**
 * P3-FE-17: the responsive pass. Every key page at 360, 768, 1024, 1440 and 1920px wide never scrolls
 * sideways (Desktop Chromium, resized), and on a phone every control has a tap area of at least 44×44px that
 * no other control covers (Phone Chromium, a touch screen). The screenshots at phone and desktop widths are
 * in the page tests (home, category, game, gallery).
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { refreshGame, requireExample, serveExample } from './support/example-game';
import { createDraftGame, publishGame, removeGame } from './support/game-state';
import { smallTargets } from './support/tap-targets';

const WIDTHS = [360, 768, 1024, 1440, 1920] as const;
const OVERFLOW_PROJECT = 'Desktop Chromium';
const TOUCH_PROJECT = 'Phone Chromium';

let catalog: Catalog | undefined;

function slugOf(list: 'categories' | 'tags' | 'collections' | 'games'): string {
  const slug = catalog?.[list][0]?.slug;
  if (slug === undefined) {
    throw new Error('The test data was not made.');
  }
  return slug;
}

/** The key pages: home, the lists, a game, search, the personal pages and a missing page. */
function keyPages(): string[] {
  return [
    '/',
    `/category/${slugOf('categories')}`,
    `/tag/${slugOf('tags')}`,
    `/collection/${slugOf('collections')}`,
    `/games/${slugOf('games')}`,
    '/search?q=Extraordinarily',
    '/favorites',
    '/recently-played',
    '/no-such-page',
  ];
}

/** How many pixels the page is wider than the window (0 when it does not scroll sideways). */
async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe('the responsive pass', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    const project = testInfo.project.name;
    test.skip(
      project !== OVERFLOW_PROJECT && project !== TOUCH_PROJECT,
      'Desktop and Phone Chromium only.',
    );
    catalog = await createCatalog({
      categories: [{ name: 'Wide Arcade', hue: 30 }],
      tags: [{ name: 'Widths' }],
      // Long titles, enough games for every row and a second page.
      games: Array.from({ length: 30 }, (_, index) => ({
        title: `An Extraordinarily Long Game Title Number ${String(index + 1)}`,
        categories: [0],
        tags: [0],
      })),
      collections: [{ title: 'Wide Picks', games: [0, 1, 2, 3, 4] }],
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('no page scrolls sideways at any width', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== OVERFLOW_PROJECT, `${OVERFLOW_PROJECT} only.`);
    test.setTimeout(180_000);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of keyPages()) {
        await page.goto(path);
        await page.waitForLoadState('load');
        expect(await sidewaysOverflow(page), `${path} at ${String(width)}px`).toBe(0);
      }
    }

    // The drawer on a phone-width window.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await sidewaysOverflow(page), 'the open drawer at 360px').toBe(0);
  });

  test('every control has a 44px tap area on a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== TOUCH_PROJECT, `${TOUCH_PROJECT} only.`);
    test.setTimeout(180_000);
    for (const path of keyPages()) {
      await page.goto(path);
      await page.waitForLoadState('load');
      expect(await sidewaysOverflow(page), path).toBe(0);
      expect(await smallTargets(page), path).toEqual([]);
    }

    await page.goto('/');
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    expect(await smallTargets(page), 'the open drawer').toEqual([]);
  });

  test('the player’s start screen fits its stage on a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== TOUCH_PROJECT, `${TOUCH_PROJECT} only.`);
    await page.goto(`/games/${slugOf('games')}`);
    await expect(page.locator('[data-player-focus]')).toBeVisible();
    // Every visible line of the start screen (title, Play, the devices) lies inside the stage, which clips
    // what does not fit: on a short stage the big icon is left out (P3-PL-05).
    const outside = await page.evaluate(() => {
      const play = document.querySelector('[data-player-focus]');
      const stage = play?.closest('.overflow-hidden')?.getBoundingClientRect();
      const lines = [...(play?.parentElement?.children ?? [])];
      if (stage === undefined || lines.length === 0) {
        return ['no start screen'];
      }
      return lines
        .map((line) => ({ text: line.textContent ?? '', box: line.getBoundingClientRect() }))
        .filter(({ box }) => box.height > 0)
        .filter(({ box }) => box.top < stage.top || box.bottom > stage.bottom)
        .map(({ text }) => text);
    });
    expect(outside).toEqual([]);
  });

  test('a game fills the phone screen in fullscreen and leaves it again', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== TOUCH_PROJECT, `${TOUCH_PROJECT} only.`);
    requireExample();
    const game = await createDraftGame();
    try {
      await publishGame(game);
      await refreshGame(request, game.slug);
      await serveExample(page, game, new URL(baseURL ?? '').origin);
      await page.goto(`/games/${game.slug}`);
      await page.getByRole('button', { name: `Play ${game.title}` }).click();
      await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
        'data-game-state',
        'ready',
      );

      await page.getByRole('button', { name: 'Play fullscreen' }).click();
      // The browser's fullscreen, or the container fixed over the window where that is refused.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const stage =
              document.fullscreenElement ?? document.querySelector('.fixed.inset-0.z-50');
            const box = stage?.getBoundingClientRect();
            return box !== undefined && box.width === innerWidth && box.height === innerHeight;
          }),
        )
        .toBe(true);

      // The exit control on the stage: the action bar is under the game now.
      await page.getByRole('button', { name: 'Exit fullscreen' }).click();
      await expect(page.getByRole('button', { name: 'Play fullscreen' })).toBeVisible();
    } finally {
      await removeGame(game);
    }
  });
});
