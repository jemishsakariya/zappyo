/**
 * P3-FE-14: ad slot placeholders reserve each placement's size, on desktops and on phones, in the server
 * HTML, so the pages do not move as they load (cumulative layout shift under 0.1). The website runs with
 * `WEB_SHOW_AD_PLACEHOLDERS=true` here; production draws no slot until Phase 5.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { refreshGame } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';

let game: TestGame;

test.beforeEach(async ({ request }) => {
  game = await createDraftGame();
  await publishGame(game);
  await refreshGame(request, game.slug);
});

test.afterEach(async () => {
  await removeGame(game);
});

/** Whether the page is narrower than the `tablet` breakpoint (640px), where phone sizes apply. */
function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) < 640;
}

function boxOf(page: Page, placement: string): Locator {
  return page.locator(`[data-ad-placement="${placement}"] [data-testid="ad-box"]`);
}

async function sizeOf(box: Locator): Promise<{ width: number; height: number }> {
  const bounds = await box.boundingBox();
  if (bounds === null) {
    throw new Error('The ad box is not on the page.');
  }
  return { width: Math.round(bounds.width), height: Math.round(bounds.height) };
}

/**
 * The page's cumulative layout shift from the moment it starts loading: every shift not caused by the
 * visitor, read once the page has settled.
 */
async function layoutShiftOf(page: Page, url: string): Promise<number> {
  await page.goto(url, { waitUntil: 'load' });
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if ('value' in entry && 'hadRecentInput' in entry && entry.hadRecentInput === false) {
              total += Number(entry.value);
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => {
          resolve(total);
        }, 1500);
      }),
  );
}

test('the game page reserves the size of its two placements for the device', async ({ page }) => {
  await page.goto(`/games/${game.slug}`);
  const below = await sizeOf(boxOf(page, 'game_below_player'));
  const sidebar = await sizeOf(boxOf(page, 'game_sidebar'));
  if (isPhone(page)) {
    expect(below.height).toBe(100);
    expect(below.width).toBeLessThanOrEqual(320);
    await expect(
      boxOf(page, 'game_below_player').getByText('game_below_player · 320×100'),
    ).toBeVisible();
  } else {
    // A leaderboard is never wider than its column, so it may be narrower than 728px; its height stays.
    expect(below.height).toBe(90);
    expect(below.width).toBeLessThanOrEqual(728);
    await expect(
      boxOf(page, 'game_below_player').getByText('game_below_player · 728×90'),
    ).toBeVisible();
  }
  // The side column's width at 300:250, never taller than 260px.
  if (sidebar.height < 260) {
    expect(sidebar.width / sidebar.height).toBeCloseTo(1.2, 1);
  } else {
    expect(sidebar.height).toBe(260);
  }
});

test('the game page and the homepage do not move as they load', async ({ page }) => {
  expect(await layoutShiftOf(page, `/games/${game.slug}`)).toBeLessThan(0.1);
  expect(await layoutShiftOf(page, '/')).toBeLessThan(0.1);
});
