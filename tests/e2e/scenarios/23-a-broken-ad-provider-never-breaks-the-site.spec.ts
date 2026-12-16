/**
 * Scenario 23, "A broken ad provider never breaks the site" (kyp/testing.md section 4; P5-PL-04). A real
 * build of the Canvas SDK example (our Star Catcher game, with the SDK's ad features allowed) is uploaded,
 * processed and published, then played on the website from the game host, with AdSense filling the game
 * page's two slots:
 *
 * - Google's script blocked (as an ad blocker blocks it), never answering, or answering with nothing: the
 *   page renders, the slots are given up without moving the page, and the game starts and plays a whole
 *   round.
 * - Where consent is required, no ad script is asked for before the visitor answers; the game plays
 *   meanwhile.
 * - At its natural break (the round is over, the visitor plays again) the game asks for an interstitial
 *   through the SDK, and goes on whether an ad was shown, held back by the frequency limit, or refused
 *   because every ad is off.
 *
 * Google is never reached: each test answers Google's script itself with `page.route`, and any other
 * request bound for a Google ad host fails the test. The ad settings are put back after every test
 * (fixtures/ads.ts), so this runs in "Site-wide Chromium".
 */
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { ADSBYGOOGLE, FAKE_ADSBYGOOGLE, shownSlots } from '@web-tests/ad-fakes';
import {
  enableAdsense,
  enableOnlyPlacements,
  setAdsSettings,
  setConsentSettings,
  setTestAdOutcomes,
  TEST_PUBLISHER_ID,
} from '@web-tests/ads-state';

import { ADMIN_TEST_ORIGIN, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  expectGoogleUntouched,
  guardGoogle,
  refreshTestWebsiteAds,
  restoreAdsAfterTest,
  snapshotAds,
  type AdsSnapshot,
} from '../fixtures/ads';
import { deleteTestGames } from '../fixtures/game-builds';
import { routeGameHostsToProxy, startGameHost, type ProxyContainer } from '../fixtures/game-host';
import { deleteTestCategories } from '../fixtures/publication';
import {
  pressPlay,
  publishRealBuild,
  WEB_TEST_ORIGIN,
  type RealBuildGame,
} from '../fixtures/website';

/** The game page's two slots. */
const GAME_PLACEMENTS = ['game_below_player', 'game_sidebar'];
/** A whole round of Star Catcher: three missed stars end it, within seconds. */
const ROUND_MS = 60_000;

let proxy: ProxyContainer | undefined;
let admin: BrowserContext | undefined;
let game: RealBuildGame | undefined;
let snapshot: AdsSnapshot | undefined;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(360_000);
  snapshot = await snapshotAds();
  proxy = await startGameHost();
  admin = await browser.newContext({ baseURL: ADMIN_TEST_ORIGIN });
  await signInThroughApi(admin, await createTestAdmin());
  game = await publishRealBuild(await admin.newPage(), 'example-canvas-sdk.zip', {
    playerSettings: { sdkCapabilities: ['LIFECYCLE', 'ADS_INTERSTITIAL', 'ADS_REWARDED'] },
  });
});

test.afterAll(async () => {
  const [adminPage] = admin?.pages() ?? [];
  if (adminPage !== undefined) {
    // Games first: a category that still has games cannot be deleted.
    await deleteTestGames({ page: adminPage });
    await deleteTestCategories({ page: adminPage });
  }
  await admin?.close();
  proxy?.stop();
});

test.beforeEach(async ({ context, page }) => {
  await guardGoogle(context);
  if (proxy === undefined) {
    throw new Error('The game host did not start.');
  }
  await routeGameHostsToProxy(page, proxy);
});

test.afterEach(async ({ context }) => {
  if (snapshot !== undefined) {
    await restoreAdsAfterTest(snapshot, []);
  }
  expectGoogleUntouched(context);
});

function testGame(): RealBuildGame {
  if (game === undefined) {
    throw new Error('The test game was not published.');
  }
  return game;
}

const gameState = (page: Page) => page.frameLocator('iframe').locator('html');
const canvas = (page: Page) => page.frameLocator('iframe').locator('canvas');
const advert = (page: Page) => page.getByRole('region', { name: 'Advertisement' });

/**
 * Opens the game page; it renders without waiting for anything an ad asked for. Returns the HTML the
 * server sent, where the reserved slots are.
 */
async function openGamePage(page: Page): Promise<string> {
  const response = await page.goto(`${WEB_TEST_ORIGIN}/games/${testGame().slug}`, {
    waitUntil: 'domcontentloaded',
  });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(testGame().title);
  return (await response?.text()) ?? '';
}

/** Presses Play, waits for the game to say it is ready, and starts a round. */
async function startPlaying(page: Page): Promise<void> {
  await pressPlay(page, testGame());
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'ready', { timeout: 30_000 });
  await canvas(page).click();
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'playing');
}

/** Lets the round run out, then plays again: the game's natural break, where it asks for an ad. */
async function playToTheBreakAndAgain(page: Page): Promise<void> {
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'over', { timeout: ROUND_MS });
  await canvas(page).click();
}

/** AdSense on both slots of the game page, with no consent needed. */
async function adsenseOnTheGamePage(): Promise<void> {
  await setAdsSettings({ adsEnabled: true, testMode: false, preGameAdsEnabled: false });
  await enableOnlyPlacements([]);
  await enableAdsense(GAME_PLACEMENTS);
  await setConsentSettings({ requireConsent: false, tool: 'NONE' });
  await refreshTestWebsiteAds();
}

test('with Google’s script blocked, never answering or empty, the page renders and the game plays', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await adsenseOnTheGamePage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // A window tall enough that both slots are near it from the start, so they ask for their ad at once.
  await page.setViewportSize({ width: 1440, height: 2400 });
  const answers: [string, (route: Route) => Promise<void>][] = [
    ['blocked', (route) => route.abort('blockedbyclient')],
    ['never answering', () => new Promise<void>(() => undefined)],
    ['empty', (route) => route.fulfill({ body: '', contentType: 'text/javascript' })],
  ];

  for (const [name, answer] of answers) {
    const asked: string[] = [];
    await page.unroute(ADSBYGOOGLE);
    await page.route(ADSBYGOOGLE, (route) => {
      asked.push(route.request().url());
      return answer(route);
    });
    // The server drew both slots, with their room kept.
    const html = await openGamePage(page);
    for (const placement of GAME_PLACEMENTS) {
      expect(html, name).toContain(`data-ad-placement="${placement}"`);
    }
    await startPlaying(page);
    // The slots are given up (emptied while seen, so nothing moves): at once when blocked, at the time
    // limit (10 s) otherwise.
    await expect(shownSlots(page), name).toHaveCount(0, { timeout: 15_000 });
    expect(asked.length, name).toBeGreaterThan(0);
    // The game played its round all the while, and starts the next one.
    await playToTheBreakAndAgain(page);
    await expect(gameState(page), name).toHaveAttribute('data-game-state', 'playing');
  }
  expect(errors).toEqual([]);
});

test('where consent is required, no ad script loads before the visitor answers, and the game plays meanwhile', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await adsenseOnTheGamePage();
  await setConsentSettings({
    requireConsent: true,
    tool: 'STUB',
    withoutConsent: 'NO_PROVIDER_ADS',
  });
  await refreshTestWebsiteAds();
  const asked: string[] = [];
  await page.route(ADSBYGOOGLE, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: FAKE_ADSBYGOOGLE, contentType: 'text/javascript' });
  });
  await page.setViewportSize({ width: 1440, height: 2400 });

  await openGamePage(page);
  const banner = page.getByRole('region', { name: 'Cookies and ads (test banner)' });
  await expect(banner).toBeVisible();
  await expect(page.locator('[data-ad-placement="game_below_player"]')).toHaveAttribute(
    'data-ad-state',
    'waiting',
  );
  await startPlaying(page);
  expect(asked).toEqual([]);
  await expect(page.locator('script[src*="adsbygoogle"]')).toHaveCount(0);

  await banner.getByRole('button', { name: 'Accept all' }).click();
  await expect(page.locator('[data-ad-placement="game_below_player"]')).toHaveAttribute(
    'data-ad-state',
    'filled',
  );
  expect(asked.length).toBeGreaterThan(0);
  expect(asked[0]).toContain(`client=${TEST_PUBLISHER_ID}`);
  await expect(gameState(page)).toHaveAttribute('data-game-state', /^(playing|over)$/);
});

test('at its natural break the game asks for an interstitial and goes on, shown, held back or refused', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  // Test mode: the `test` provider answers the in-game ads; nothing is asked of any outside host.
  await setAdsSettings({
    adsEnabled: true,
    testMode: true,
    preGameAdsEnabled: false,
    midGameAdsEnabled: true,
    interstitialMinSeconds: 180,
    interstitialMaxPerSession: 6,
  });
  await enableOnlyPlacements([]);
  await refreshTestWebsiteAds();
  await setTestAdOutcomes(context, WEB_TEST_ORIGIN, { delayMs: 1500 });

  // The first break: the game waits behind the advert, then plays again.
  await openGamePage(page);
  await startPlaying(page);
  await playToTheBreakAndAgain(page);
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'ad');
  await expect(advert(page).getByRole('img', { name: 'Test interstitial ad' })).toBeVisible();
  await expect(advert(page)).toHaveCount(0);
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'playing');

  // The next break comes sooner than the frequency limit allows: no advert, and the game goes on.
  await playToTheBreakAndAgain(page);
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'playing');
  await expect(advert(page)).toHaveCount(0);

  // Every ad off (the emergency switch): the game is told at once, and plays again.
  await setAdsSettings({ adsEnabled: false, offReason: 'End-to-end drill' });
  await refreshTestWebsiteAds();
  await openGamePage(page);
  await startPlaying(page);
  await playToTheBreakAndAgain(page);
  await expect(gameState(page)).toHaveAttribute('data-game-state', 'playing');
  await expect(advert(page)).toHaveCount(0);
});
