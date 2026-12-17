/**
 * P7-FE-01 to P7-FE-04: the events our own analytics sends from the browser. Each test answers the
 * analytics route itself (`support/analytics-state.ts`) and reads the batches the page sent: page views on
 * the first page, on client navigations and on back; `category_view`; the game page's player funnel with
 * the SDK's lifecycle events and the session of a page left while playing; `search_performed`; the
 * favorite events; and nothing at all from an admin preview. The website's test server counts automated
 * browsers (`ANALYTICS_COUNT_AUTOMATED_BROWSERS=true`); the settings' collecting switch is on by default.
 */
import { type Page } from '@playwright/test';

import { captureAnalytics, namesOf, pageViewsOf } from './support/analytics-state';
import { expect, test } from './support/csp-test';
import { refreshGame, requireExample, serveExample } from './support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from './support/game-state';

/** The one project these tests run in: one visit plays a real game. */
const ONLY_PROJECT = 'Desktop Chromium';

/** A round of the Canvas SDK example ends after three missed stars. */
const ROUND_MS = 60_000;

let game: TestGame | undefined;

function testGame(): TestGame {
  if (game === undefined) {
    throw new Error('The test game was not made.');
  }
  return game;
}

/** The game frame's own page state (`data-game-state` of the Canvas SDK example). */
function gameState(page: Page) {
  return page.frameLocator('iframe').locator('html');
}

test.describe('analytics events', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    requireExample();
    game = await createDraftGame();
    await publishGame(game);
  });

  test.afterAll(async () => {
    if (game !== undefined) {
      await removeGame(game);
      game = undefined;
    }
  });

  test('a page view for the first page, each client navigation and back, with one tab id', async ({
    page,
  }) => {
    const captured = await captureAnalytics(page);
    await page.goto('/?utm_source=Newsletter&utm_medium=email&secret=1');
    await expect.poll(() => pageViewsOf(captured.events)).toEqual(['/ HOME']);

    await page.getByRole('contentinfo').getByRole('link', { name: 'All games' }).click();
    await expect(page).toHaveURL('/games');
    await expect.poll(() => pageViewsOf(captured.events)).toEqual(['/ HOME', '/games GAME_LIST']);

    await page.goBack();
    await expect(page).toHaveURL(/\/\?utm_source/);
    await expect
      .poll(() => pageViewsOf(captured.events))
      .toEqual(['/ HOME', '/games GAME_LIST', '/ HOME']);

    // The path is sent without its query; the campaign and the arrival ride on every batch.
    const tabIds = new Set(captured.bodies.map((body) => body.tabId));
    expect(tabIds.size).toBe(1);
    expect([...tabIds][0]).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const body of captured.bodies) {
      expect(body.entry).toEqual({
        referrerHost: null,
        campaignSource: 'newsletter',
        campaignMedium: 'email',
      });
    }
    expect(JSON.stringify(captured.bodies)).not.toContain('secret');

    // Nothing the client keeps reaches a cookie or the page's storage.
    const stored = await page.evaluate(() => [
      document.cookie,
      JSON.stringify({ ...window.localStorage }),
      JSON.stringify({ ...window.sessionStorage }),
    ]);
    for (const value of stored) {
      expect(value).not.toContain([...tabIds][0] ?? 'no tab id');
    }
  });

  test('a category page also sends category_view with the category id', async ({ page }) => {
    const captured = await captureAnalytics(page);
    const slug = `arcade-${testGame().gameKey.slice(1)}`;
    await page.goto(`/category/${slug}`);
    await expect.poll(() => namesOf(captured.events)).toEqual(['page_view', 'category_view']);
    expect(captured.events[1]?.properties).toEqual({ categoryId: testGame().categoryId });
    expect(pageViewsOf(captured.events)).toEqual([`/category/${slug} CATEGORY`]);
  });

  test('the game page sends the player funnel, the lifecycle events and the session when left', async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(ROUND_MS + 60_000);
    const { gameId, buildId, slug, title } = testGame();
    await refreshGame(request, slug);
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    const captured = await captureAnalytics(page);

    await page.goto(`/games/${slug}`);
    await expect
      .poll(() => namesOf(captured.events).sort())
      .toEqual(['game_player_load', 'page_view']);
    expect(captured.events.find((event) => event.name === 'page_view')?.properties).toEqual({
      path: `/games/${slug}`,
      pageType: 'GAME',
      referrerHost: null,
      gameId,
    });

    await page.getByRole('button', { name: `Play ${title}` }).click();
    await expect(gameState(page)).toHaveAttribute('data-game-state', 'ready', { timeout: 30_000 });
    // Start at the far left edge: most stars fall past the basket, so the round ends soon.
    await page
      .frameLocator('iframe')
      .locator('canvas')
      .click({ position: { x: 2, y: 160 } });
    await expect(gameState(page)).toHaveAttribute('data-game-state', 'over', { timeout: ROUND_MS });
    await expect.poll(() => namesOf(captured.events)).toContain('game_over');

    const funnel = captured.events.filter((event) => event.name !== 'page_view');
    expect(namesOf(funnel)).toEqual([
      'game_player_load',
      'game_play_click',
      'game_launch_attempt',
      'game_load_success',
      'game_started',
      'game_over',
    ]);
    expect(funnel[2]?.properties).toEqual({ gameId, buildId, adapter: 'hosted-html5' });
    expect(funnel[3]?.properties).toMatchObject({ gameId, buildId, signal: 'SDK_READY' });

    // Leaving the page while the game plays ends its session, sent with the beacon. The page's own
    // `pagehide` is fired here: Playwright cannot catch a beacon sent while a page really unloads.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect.poll(() => namesOf(captured.events)).toContain('game_session_end');
    const session = captured.events.find((event) => event.name === 'game_session_end');
    expect(session?.properties).toMatchObject({ gameId });
  });

  test('a search sends search_performed with its normalised text and result count, once', async ({
    page,
  }) => {
    const captured = await captureAnalytics(page);
    const word = `Qzxv${testGame().gameKey}`;
    await page.goto(`/search?q=${encodeURIComponent(`  ${word}  Nothing `)}`);
    await expect(page.getByRole('heading', { name: 'No games match that search' })).toBeVisible();
    // The search's own effect runs before the root's page view: the order within a page is not fixed.
    await expect
      .poll(() => namesOf(captured.events).sort())
      .toEqual(['page_view', 'search_performed']);
    const search = captured.events.find((event) => event.name === 'search_performed');
    expect(search?.properties).toEqual({
      query: `${word.toLowerCase()} nothing`,
      resultCount: 0,
    });
    expect(pageViewsOf(captured.events)).toEqual(['/search SEARCH']);
  });

  test('the favorite heart sends favorite_added and favorite_removed', async ({
    page,
    request,
  }) => {
    const { gameId, slug } = testGame();
    await refreshGame(request, slug);
    const captured = await captureAnalytics(page);
    await page.goto(`/games/${slug}`);
    const add = page.getByRole('button', { name: 'Add to favorites' });
    await expect(add).toBeEnabled();
    await add.click();
    await page.getByRole('button', { name: 'Remove from favorites' }).click();
    await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();

    await expect
      .poll(() =>
        captured.events.filter((event) => event.name.startsWith('favorite_')).map((event) => event),
      )
      .toMatchObject([
        { name: 'favorite_added', properties: { gameId } },
        { name: 'favorite_removed', properties: { gameId } },
      ]);
  });

  test('an admin preview sends nothing', async ({ page }) => {
    const captured = await captureAnalytics(page);
    await page.goto('/preview/pages/0190f0f0-0000-7000-8000-000000000999');
    // The page's leaving hands anything waiting to the beacon (fired here: Playwright cannot catch a
    // beacon sent while a page really unloads); the next page's own view, sent later, proves the wait.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await page.goto('/faq');
    await expect.poll(() => pageViewsOf(captured.events)).toEqual(['/faq FAQ']);
    expect(captured.events.every((event) => !JSON.stringify(event).includes('/preview'))).toBe(
      true,
    );
  });
});
