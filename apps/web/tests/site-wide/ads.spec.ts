/**
 * Phase 5 advertising on the website (P5-FE-04 to P5-FE-14), against the real API: the ad settings,
 * placements and providers are stored as an admin save stores them, and the caches are refreshed as the
 * API's invalidator refreshes them. Ads change every page, so these tests run in "Site-wide Chromium"
 * (playwright.config.ts), one at a time, and put every ad setting back when they end.
 *
 * - The six system placements draw the real `AdSlot` in test mode: labelled, with the reserved size, and
 *   nothing moves as the page loads.
 * - A slot the provider cannot fill collapses; a provider script that is blocked or hangs never stops the
 *   page or the game.
 * - The pre-game advert shows in the player, then the game starts.
 * - The STUB consent banner: nothing is asked of AdSense before an answer or after a refusal.
 * - `/ads.txt` serves the saved file, `404` while none is saved.
 * - The emergency switch (P5-FE-14): one save removes every ad from every page once the caches refresh.
 */
import { randomUUID } from 'node:crypto';

import { dataOf, PublicAdsConfigSchema } from '@zappyo/validation';
import { type APIRequestContext, type Frame, type Locator, type Page } from '@playwright/test';

import {
  ADSBYGOOGLE,
  FAKE_ADSBYGOOGLE,
  gameAdAnswer,
  shownSlots,
  startGameAd,
  stopGoogleAdHosts,
  UNFILLED_ADSBYGOOGLE,
} from '../support/ad-fakes';
import {
  enableAdsense,
  enableOnlyPlacements,
  refreshAds,
  restoreAds,
  setAdsSettings,
  setConsentSettings,
  setTestAdOutcomes,
  snapshotAds,
  SYSTEM_PLACEMENTS,
  TEST_PUBLISHER_ID,
  type AdsSnapshot,
} from '../support/ads-state';
import { refreshCaches, revalidateWebsiteTags } from '../support/cache-refresh';
import { createCatalog, removeCatalog, type Catalog } from '../support/catalog-state';
import { expect, test } from '../support/csp-test';
import { withClient } from '../support/database';
import { refreshGame, requireExample, serveExample } from '../support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from '../support/game-state';

/** The API the website reads, as `playwright.config.ts` starts it. */
const API_ORIGIN = 'http://localhost:4000';
const ADS_TXT = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n';

/** The least room between Play, the action bar or the page links and any ad slot (ads-and-consent.md section 3). */
const MIN_CONTROL_TO_AD_PX = 24;

let snapshot: AdsSnapshot | undefined;
/** Requests to Google's ad hosts that no test answered: stopped, and the test fails. */
let reachedGoogle: string[] = [];
let game: TestGame | undefined;
/**
 * Games for the list pages, as a fresh database has none: a list draws its in-feed slot only from 7 games on
 * (`AD_SLOT_MIN_GAMES` in `features/catalog/components/list-page.tsx`), and its page links only past one
 * page of 24 (`LIST_PAGE_SIZE`). 25 games give `/games` both.
 */
let listGames: Catalog | undefined;
const LIST_GAMES = 25;
let postSlug = '';

function slotOf(page: Page, placement: string): Locator {
  return page.locator(`[data-ad-placement="${placement}"]`);
}

function boxOf(page: Page, placement: string): Locator {
  return slotOf(page, placement).getByTestId('ad-box');
}

/** Brings the slot near the window, where it asks for its ad (slots further down wait, by design). */
async function scrollToSlot(page: Page, placement: string): Promise<void> {
  await boxOf(page, placement).scrollIntoViewIfNeeded();
}

async function boundsOf(
  locator: Locator,
): Promise<{ top: number; bottom: number; width: number; height: number }> {
  const bounds = await locator.boundingBox();
  if (bounds === null) {
    throw new Error('The element is not on the page.');
  }
  return {
    top: bounds.y,
    bottom: bounds.y + bounds.height,
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
  };
}

/** The page's cumulative layout shift, read `settleMs` after the page has loaded. */
async function layoutShiftOf(page: Page, url: string, settleMs = 1500): Promise<number> {
  await page.goto(url, { waitUntil: 'load' });
  return page.evaluate(
    (waitMs) =>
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
        }, waitMs);
      }),
    settleMs,
  );
}

/** How many ad slots sit inside the player's stage (there must be none). */
async function slotsInsideStage(page: Page): Promise<number> {
  return page.getByRole('button', { name: `Play ${testGame().title}` }).evaluate((play) => {
    // The game's box is the focusable element around the screens; the stage is the box's parent.
    const stage = play.closest('[tabindex="-1"]')?.parentElement;
    if (stage === null || stage === undefined) {
      throw new Error('The player stage is not on the page.');
    }
    return stage.querySelectorAll('[data-ad-placement]').length;
  });
}

/** Records every CSP violation the page reports. */
async function watchForViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`);
    });
  });
  return async () =>
    page.evaluate(() => {
      const value: unknown = Reflect.get(window, '__cspViolations');
      return Array.isArray(value) ? value.map(String) : [];
    });
}

/** Switches ads on or off for the test game, as the game form saves it, and refreshes its page. */
async function setGameAds(request: APIRequestContext, isAdsEnabled: boolean): Promise<void> {
  await withClient(async (client) => {
    await client.query(`update games set is_ads_enabled = $1, updated_at = now() where id = $2`, [
      isAdsEnabled,
      testGame().gameId,
    ]);
  });
  await refreshGame(request, testGame().slug);
}

/** The capabilities the test game's SDK may use, as the game form saves them. */
async function setGameCapabilities(
  request: APIRequestContext,
  capabilities: readonly string[],
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update game_runtime_configs set sdk_capabilities = $1::text[], updated_at = now()
       where game_id = $2`,
      [capabilities, testGame().gameId],
    );
  });
  await refreshGame(request, testGame().slug);
}

/**
 * The smallest gap, in pixels, between a control and the box of any ad on the page: the part an ad is drawn
 * in and can be clicked (the label above it is plain text).
 */
async function nearestAdGap(page: Page, control: Locator): Promise<number> {
  const target = await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
  });
  const slots = await page
    .locator('[data-ad-placement] [data-testid="ad-box"]')
    .evaluateAll((elements) =>
      elements
        .map((element) => element.getBoundingClientRect())
        .filter((box) => box.width > 0 && box.height > 0)
        .map((box) => ({ top: box.top, bottom: box.bottom, left: box.left, right: box.right })),
    );
  if (slots.length === 0) {
    throw new Error('No ad slot is drawn on the page.');
  }
  return Math.min(
    ...slots.map((slot) => {
      const across = Math.max(0, slot.left - target.right, target.left - slot.right);
      const down = Math.max(0, slot.top - target.bottom, target.top - slot.bottom);
      return Math.hypot(across, down);
    }),
  );
}

/** The game's own frame, where the Canvas SDK example runs. */
async function gameFrameOf(page: Page): Promise<Frame> {
  await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-game-state',
    'ready',
  );
  const frame = page.frames().find((candidate) => candidate.url().includes(testGame().gameKey));
  if (frame === undefined) {
    throw new Error('The game frame is not on the page.');
  }
  return frame;
}

function testGame(): TestGame {
  if (game === undefined) {
    throw new Error('The test game was not created.');
  }
  return game;
}

/** Test mode with the six system placements on: every slot is filled by the `test` provider. */
async function turnOnTestMode(
  page: Page,
  baseURL: string,
  outcomes: Record<string, unknown>,
): Promise<void> {
  await setAdsSettings({ adsEnabled: true, testMode: true, preGameAdsEnabled: false });
  await enableOnlyPlacements(SYSTEM_PLACEMENTS);
  await refreshAds(page.request);
  await setTestAdOutcomes(page.context(), baseURL, outcomes);
}

test.describe('advertising', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ request }) => {
    requireExample();
    snapshot = await snapshotAds();
    listGames = await createCatalog({
      categories: [{ name: 'Ad list games', hue: null }],
      games: Array.from({ length: LIST_GAMES }, (_, index) => ({
        title: `Ad list game ${String(index + 1)}`,
        categories: [0],
      })),
    });
    await refreshCaches(request, ['games']);
    game = await createDraftGame();
    await publishGame(game);
    await refreshGame(request, game.slug);
    // The Canvas SDK example asks for ads only with the capabilities (mid-game ads, P5-FE-08).
    await setGameCapabilities(request, ['LIFECYCLE', 'ADS_INTERSTITIAL', 'ADS_REWARDED']);
    postSlug = `ads-post-${randomUUID().slice(0, 8)}`;
    await withClient(async (client) => {
      await client.query(
        `insert into blog_posts (id, slug, title, excerpt, content_html, table_of_contents, reading_time_minutes,
           status, published_at, updated_at)
         values (uuidv7(), $1, 'Ads test post', 'A short excerpt.', '<p>Plenty to read.</p>', '[]'::jsonb, 1,
           'PUBLISHED'::content_status, now(), now())`,
        [postSlug],
      );
    });
    await revalidateWebsiteTags(request, ['blog']);
  });

  test.beforeEach(async ({ context }) => {
    // A page route set by a test comes first; anything else bound for Google is stopped here.
    reachedGoogle = await stopGoogleAdHosts(context);
  });

  test.afterEach(() => {
    expect(reachedGoogle, 'requests bound for Google that no test answered').toEqual([]);
  });

  test.afterAll(async ({ request }) => {
    if (snapshot !== undefined) {
      await restoreAds(request, snapshot);
      snapshot = undefined;
    }
    if (game !== undefined) {
      await removeGame(game);
      game = undefined;
    }
    if (listGames !== undefined) {
      await removeCatalog(listGames);
      listGames = undefined;
      await refreshCaches(request, ['games']);
    }
    await withClient(async (client) => {
      await client.query(`delete from blog_posts where slug = $1`, [postSlug]);
    });
    await revalidateWebsiteTags(request, ['blog']);
  });

  test('test mode draws the six system placements, labelled, with their reserved size (P5-FE-04)', async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 0 });
    const violations = await watchForViolations(page);

    // Home: the leaderboard where the homepage puts its ad section, filled by the test provider.
    await page.goto('/');
    await expect(slotOf(page, 'home_leaderboard')).toHaveAttribute('data-ad-state', 'waiting');
    await scrollToSlot(page, 'home_leaderboard');
    await expect(slotOf(page, 'home_leaderboard')).toHaveAttribute('data-ad-state', 'filled');
    await expect(slotOf(page, 'home_leaderboard').getByText('Advertisement')).toBeVisible();
    await expect(boxOf(page, 'home_leaderboard')).toContainText('Test ad · home_leaderboard');
    expect((await boundsOf(boxOf(page, 'home_leaderboard'))).height).toBe(90);
    const order = await page
      .locator('main h2, main [data-ad-placement]')
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-ad-placement') ?? element.textContent),
      );
    const at = order.indexOf('home_leaderboard');
    expect(order.slice(at - 1, at + 2)).toEqual([
      'Trending now',
      'home_leaderboard',
      'New this week',
    ]);

    // A list page: under the grid, at least 24px from the page links.
    await page.goto('/games');
    const infeed = boxOf(page, 'category_infeed');
    await scrollToSlot(page, 'category_infeed');
    await expect(slotOf(page, 'category_infeed')).toHaveAttribute('data-ad-state', 'filled');
    const infeedBounds = await boundsOf(infeed);
    expect(infeedBounds.height).toBe(90);
    expect(infeedBounds.width).toBeLessThanOrEqual(970);
    const pagination = await boundsOf(page.getByRole('navigation', { name: 'Pagination' }));
    expect(pagination.top - infeedBounds.bottom).toBeGreaterThanOrEqual(24);

    // The game page: under the player, at least 24px from the action bar, and the side column.
    await page.goto(`/games/${testGame().slug}`);
    await scrollToSlot(page, 'game_below_player');
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'filled');
    const below = await boundsOf(boxOf(page, 'game_below_player'));
    expect(below.height).toBe(90);
    expect(below.width).toBeLessThanOrEqual(728);
    const restart = await boundsOf(page.getByRole('button', { name: 'Restart the game' }));
    expect(below.top - restart.bottom).toBeGreaterThanOrEqual(24);
    const play = await boundsOf(page.getByRole('button', { name: `Play ${testGame().title}` }));
    expect(below.top - play.bottom).toBeGreaterThanOrEqual(24);
    expect(await slotsInsideStage(page)).toBe(0);
    await scrollToSlot(page, 'game_sidebar');
    await expect(slotOf(page, 'game_sidebar')).toHaveAttribute('data-ad-state', 'filled');
    const sidebar = await boundsOf(boxOf(page, 'game_sidebar'));
    expect(sidebar).toMatchObject({ width: 300, height: 250 });

    // The blog: under the post list, and under a post's text.
    await page.goto('/blog');
    await scrollToSlot(page, 'blog_list_infeed');
    await expect(slotOf(page, 'blog_list_infeed')).toHaveAttribute('data-ad-state', 'filled');
    await page.goto(`/blog/${postSlug}`);
    await scrollToSlot(page, 'blog_post_bottom');
    await expect(slotOf(page, 'blog_post_bottom')).toHaveAttribute('data-ad-state', 'filled');

    expect(await violations()).toEqual([]);

    // A phone gets the phone size.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/games/${testGame().slug}`);
    const phone = await boundsOf(boxOf(page, 'game_below_player'));
    expect(phone.height).toBe(100);
    expect(phone.width).toBeLessThanOrEqual(320);
    // The side slot moves under the game's information on a phone.
    await scrollToSlot(page, 'game_sidebar');
    await expect(slotOf(page, 'game_sidebar')).toHaveAttribute('data-ad-state', 'filled');
    const belowAfterScroll = await boundsOf(boxOf(page, 'game_below_player'));
    expect((await boundsOf(boxOf(page, 'game_sidebar'))).top).toBeGreaterThan(
      belowAfterScroll.bottom,
    );

    // The other pages on a phone: each slot filled, with its phone size.
    const phonePages: readonly [string, string, number][] = [
      ['/', 'home_leaderboard', 100],
      ['/games', 'category_infeed', 250],
      ['/blog', 'blog_list_infeed', 100],
      [`/blog/${postSlug}`, 'blog_post_bottom', 100],
    ];
    for (const [path, placement, height] of phonePages) {
      await page.goto(path);
      await scrollToSlot(page, placement);
      await expect(slotOf(page, placement), path).toHaveAttribute('data-ad-state', 'filled');
      const bounds = await boundsOf(boxOf(page, placement));
      expect(bounds.height, path).toBe(height);
      expect(bounds.width, path).toBeLessThanOrEqual(320);
    }
  });

  test('switching one placement off removes only that slot once the caches refresh (P5-FE-05)', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 0 });
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_sidebar')).toHaveCount(1);

    await enableOnlyPlacements(SYSTEM_PLACEMENTS.filter((key) => key !== 'game_sidebar'));
    await refreshAds(page.request);
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_sidebar')).toHaveCount(0);
    await expect(slotOf(page, 'game_below_player')).toHaveCount(1);
  });

  test('no ad sits within 24px of Play, the action bar or the page links, on a computer or a phone (P5-PL-03)', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 0 });
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      const wide = `${String(viewport.width)} wide`;
      await page.goto(`/games/${testGame().slug}`);
      await expect(slotOf(page, 'game_below_player')).toBeVisible();
      const controls: [string, Locator][] = [
        ['Play', page.getByRole('button', { name: `Play ${testGame().title}` })],
        ['Restart', page.getByRole('button', { name: 'Restart the game' })],
        ['Fullscreen', page.getByRole('button', { name: 'Play fullscreen' })],
      ];
      for (const [name, control] of controls) {
        expect(await nearestAdGap(page, control), `${name}, ${wide}`).toBeGreaterThanOrEqual(
          MIN_CONTROL_TO_AD_PX,
        );
      }
      expect(await slotsInsideStage(page), wide).toBe(0);

      await page.goto('/games');
      await expect(slotOf(page, 'category_infeed')).toBeVisible();
      const pages = page.getByRole('navigation', { name: 'Pagination' });
      expect(await nearestAdGap(page, pages), `Pagination, ${wide}`).toBeGreaterThanOrEqual(
        MIN_CONTROL_TO_AD_PX,
      );
    }
  });

  test('pages do not move when ads come late or never, on a computer or a phone (P5-PL-03)', async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(240_000);
    // Windows tall enough that every slot of the page asks for its ad at once.
    const viewports = [
      { width: 1440, height: 2400 },
      { width: 390, height: 2400 },
    ];
    const paths = ['/', '/games', `/games/${testGame().slug}`, '/blog', `/blog/${postSlug}`];
    // Late: each ad comes 2.5 s after it is asked for; the page is watched for 4 s.
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 2500 });
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      for (const path of paths) {
        const name = `${path} ${String(viewport.width)} wide`;
        expect(await layoutShiftOf(page, path, 4000), name).toBeLessThanOrEqual(0.1);
      }
    }
    // Never: the provider hangs until the registry's time limit (10 s) gives the slots up. Also at a
    // phone's own height, where a closing slot under the player or a post would move what is seen.
    await setTestAdOutcomes(page.context(), baseURL ?? '', { display: 'timeout' });
    for (const viewport of [...viewports, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const [path, placement] of [
        [`/games/${testGame().slug}`, 'game_below_player'],
        [`/blog/${postSlug}`, 'blog_post_bottom'],
      ] as const) {
        const name = `${path} ${String(viewport.width)}×${String(viewport.height)}`;
        expect(await layoutShiftOf(page, path, 12_000), name).toBeLessThanOrEqual(0.1);
        // Given up without moving the page: emptied while seen, or gone. (A slot further down a short
        // window is not asked yet, so it still waits.)
        await expect(shownSlots(page).and(slotOf(page, placement)), name).toHaveCount(0);
      }
    }
  });

  test('pages with filled slots do not move as they load', async ({ page, baseURL }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 300 });
    expect(await layoutShiftOf(page, `/games/${testGame().slug}`)).toBeLessThan(0.1);
    expect(await layoutShiftOf(page, '/')).toBeLessThan(0.1);
  });

  test('a slot the provider cannot fill keeps its room while seen, unlabelled, and goes once off the screen', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { display: 'unfilled', delayMs: 0 });
    // A window tall enough that both slots are on it from the start, so both ask for their ad.
    await page.setViewportSize({ width: 1440, height: 2400 });
    expect(await layoutShiftOf(page, `/games/${testGame().slug}`)).toBe(0);
    for (const placement of ['game_below_player', 'game_sidebar']) {
      await expect(slotOf(page, placement)).toHaveAttribute('data-ad-state', 'emptied');
      expect((await boundsOf(boxOf(page, placement))).height).toBe(
        placement === 'game_sidebar' ? 250 : 90,
      );
    }
    await expect(
      page.getByText('Advertisement', { exact: true }).filter({ visible: true }),
    ).toHaveCount(0);
    // Off the screen (a small window at the foot of the page), label and box go together.
    await page.setViewportSize({ width: 1440, height: 300 });
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect(slotOf(page, 'game_below_player')).toHaveCount(0);
    await expect(slotOf(page, 'game_sidebar')).toHaveCount(0);
    await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0);
  });

  test('the pre-game advert shows in the player, then the game starts (P5-FE-10)', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 1500 });
    await setAdsSettings({ preGameAdsEnabled: true });
    await refreshAds(page.request);
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);

    await page.goto(`/games/${testGame().slug}`);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    const advert = page.getByRole('region', { name: 'Advertisement' });
    await expect(advert).toBeVisible();
    await expect(advert.getByRole('img', { name: 'Test interstitial ad' })).toBeVisible();
    await expect(advert).toBeFocused();

    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
    await expect(advert).toHaveCount(0);
  });

  test('a failed pre-game advert, or a game with ads off, goes straight to the game (P5-FE-10)', async ({
    page,
    baseURL,
    request,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 0 });
    await setAdsSettings({ preGameAdsEnabled: true });
    await refreshAds(page.request);
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    const isReady = page.frameLocator('iframe').locator('html');

    for (const interstitial of ['error', 'blocked', 'unfilled']) {
      await setTestAdOutcomes(page.context(), baseURL ?? '', { interstitial, delayMs: 0 });
      await page.goto(`/games/${testGame().slug}`);
      await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
      await expect(isReady, interstitial).toHaveAttribute('data-game-state', 'ready');
      await expect(page.getByRole('region', { name: 'Advertisement' })).toHaveCount(0);
    }

    // A game with ads off: an advert that would last 20 s never runs, so the game is ready long before.
    await setTestAdOutcomes(page.context(), baseURL ?? '', { delayMs: 20_000 });
    await setGameAds(request, false);
    try {
      await page.goto(`/games/${testGame().slug}`);
      await expect(page.locator('[data-ad-placement]')).toHaveCount(0);
      await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
      await expect(isReady).toHaveAttribute('data-game-state', 'ready', { timeout: 10_000 });
      await expect(page.getByRole('region', { name: 'Advertisement' })).toHaveCount(0);
    } finally {
      await setGameAds(request, true);
    }
  });

  test('a cross-origin isolated game page shows no ad and no pre-game advert (P8-FE-12, FE-0035)', async ({
    page,
    baseURL,
  }) => {
    // A game of its own: the website keeps each game's isolation switch for a short while, so the shared
    // test game, already seen with the switch off, would answer as before.
    const isolatedGame = await createDraftGame();
    try {
      await withClient(async (client) => {
        await client.query(
          `update game_runtime_configs set is_cross_origin_isolated = true, updated_at = now()
           where game_id = $1`,
          [isolatedGame.gameId],
        );
      });
      await publishGame(isolatedGame);
      await refreshGame(page.request, isolatedGame.slug);
      await turnOnTestMode(page, baseURL ?? '', { delayMs: 1500 });
      await setAdsSettings({ preGameAdsEnabled: true });
      await refreshAds(page.request);
      await serveExample(page, isolatedGame, new URL(baseURL ?? '').origin, { isolated: true });

      const response = await page.goto(`/games/${isolatedGame.slug}`);
      expect(response?.headers()['cross-origin-opener-policy']).toBe('same-origin');
      expect(response?.headers()['cross-origin-embedder-policy']).toBe('require-corp');
      expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await expect(page.locator('[data-ad-placement]')).toHaveCount(0);

      await page.getByRole('button', { name: `Play ${isolatedGame.title}` }).click();
      await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
        'data-game-state',
        'ready',
      );
      await expect(page.getByRole('region', { name: 'Advertisement' })).toHaveCount(0);
      await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0);
    } finally {
      await removeGame(isolatedGame);
      await refreshGame(page.request, isolatedGame.slug);
    }
  });

  test('a game asks for an ad mid-game: paused, the advert over it, resumed, and answered (P5-FE-08)', async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 1000 });
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    const cases: readonly [
      string,
      'interstitial' | 'rewarded',
      Record<string, unknown>,
      string,
      boolean,
    ][] = [
      ['an interstitial shown', 'interstitial', {}, 'shown', false],
      ['a rewarded ad watched', 'rewarded', {}, 'shown', true],
      ['a rewarded ad skipped', 'rewarded', { rewarded: 'skipped' }, 'skipped', false],
      [
        'an interstitial that errs',
        'interstitial',
        { interstitial: 'error' },
        'unavailable',
        false,
      ],
      [
        'an interstitial blocked',
        'interstitial',
        { interstitial: 'blocked' },
        'unavailable',
        false,
      ],
    ];
    for (const [name, adType, outcomes, status, rewarded] of cases) {
      await setTestAdOutcomes(page.context(), baseURL ?? '', { delayMs: 1000, ...outcomes });
      await page.goto(`/games/${testGame().slug}`);
      await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
      const frame = await gameFrameOf(page);
      await startGameAd(frame, adType);
      const advert = page.getByRole('region', { name: 'Advertisement' });
      await expect(advert, name).toBeVisible();
      await expect(advert, name).toHaveCount(0);
      const answer = await gameAdAnswer(frame);
      expect(answer, name).toEqual({ status, rewarded, events: ['pause', 'resume'] });
      // The game goes on: its frame is still there and still answers.
      await expect(page.frameLocator('iframe').locator('html'), name).toHaveAttribute(
        'data-game-state',
        'ready',
      );
    }
  });

  test('a mid-game advert shows in fullscreen, over the game (P5-FE-08)', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 1500 });
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    await page.goto(`/games/${testGame().slug}`);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    const frame = await gameFrameOf(page);
    await page.getByRole('button', { name: 'Play fullscreen' }).click();
    await expect(page.getByRole('button', { name: 'Leave fullscreen' })).toBeVisible();
    await startGameAd(frame, 'interstitial');
    const advert = page.getByRole('region', { name: 'Advertisement' });
    await expect(advert.getByRole('img', { name: 'Test interstitial ad' })).toBeVisible();
    // The advert covers the game's box, which fills the screen's height in fullscreen.
    const covered = await boundsOf(advert);
    const game = await boundsOf(page.locator('iframe'));
    expect(covered).toEqual(game);
    expect(covered.height).toBeGreaterThan(800);
    expect((await gameAdAnswer(frame)).status).toBe('shown');
  });

  test('a mid-game ad the provider never answers ends at the time limit, and the game resumes (P5-FE-08)', async ({
    page,
    baseURL,
  }) => {
    // The registry's limit for an ad break is 90 s (AD_BREAK_TIMEOUT_MS).
    test.setTimeout(150_000);
    await turnOnTestMode(page, baseURL ?? '', { interstitial: 'timeout', delayMs: 0 });
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    await page.goto(`/games/${testGame().slug}`);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    const frame = await gameFrameOf(page);
    await startGameAd(frame, 'interstitial');
    const advert = page.getByRole('region', { name: 'Advertisement' });
    await expect(advert).toBeVisible();
    await expect(advert).toHaveCount(0, { timeout: 100_000 });
    expect(await gameAdAnswer(frame)).toEqual({
      status: 'unavailable',
      rewarded: false,
      events: ['pause', 'resume'],
    });
  });

  test('/ads.txt serves the saved file, and answers 404 while none is saved (P5-FE-12)', async ({
    request,
  }) => {
    await setAdsSettings({ adsTxt: '' });
    await refreshAds(request);
    expect((await request.get('/ads.txt')).status()).toBe(404);

    await setAdsSettings({ adsTxt: ADS_TXT });
    await refreshAds(request);
    const response = await request.get('/ads.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe(ADS_TXT);
  });

  test('the STUB banner: AdSense is asked for nothing before an answer or after a refusal (P5-FE-05, P5-FE-06)', async ({
    page,
  }) => {
    await setAdsSettings({ adsEnabled: true, testMode: false, preGameAdsEnabled: false });
    await enableOnlyPlacements([]);
    await enableAdsense(['game_below_player']);
    await setConsentSettings({
      requireConsent: true,
      tool: 'STUB',
      withoutConsent: 'NO_PROVIDER_ADS',
    });
    await refreshAds(page.request);
    const asked: string[] = [];
    await page.route(ADSBYGOOGLE, (route) => {
      asked.push(route.request().url());
      return route.fulfill({ body: FAKE_ADSBYGOOGLE, contentType: 'text/javascript' });
    });

    await page.goto(`/games/${testGame().slug}`);
    const banner = page.getByRole('region', { name: 'Cookies and ads (test banner)' });
    await expect(banner).toBeVisible();
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'waiting');
    expect(asked).toEqual([]);

    await banner.getByRole('button', { name: 'Refuse' }).click();
    await expect(shownSlots(page)).toHaveCount(0);
    expect(asked).toEqual([]);

    // "Cookie settings" in the footer opens the banner again.
    await page.getByRole('button', { name: 'Cookie settings' }).click();
    await banner.getByRole('button', { name: 'Accept all' }).click();
    await page.reload();
    await scrollToSlot(page, 'game_below_player');
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'filled');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`client=${TEST_PUBLISHER_ID}`);
    await expect(boxOf(page, 'game_below_player').locator('ins.adsbygoogle')).toHaveAttribute(
      'data-ad-slot',
      '1234567890',
    );
  });

  test('the emergency switch removes every ad once the caches refresh, and the site works (P5-FE-14)', async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 0 });
    await setAdsSettings({ preGameAdsEnabled: true });
    await refreshAds(page.request);
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_below_player')).toBeVisible();

    // The switch, saved as the admin's emergency switch saves it, and the caches refreshed.
    await setAdsSettings({ adsEnabled: false, offReason: 'Emergency drill' });
    await refreshAds(page.request);

    const config = await page.request.get(`${API_ORIGIN}/v1/ads/config`);
    const answer = dataOf(PublicAdsConfigSchema).parse(await config.json());
    expect(answer.data.isEnabled).toBe(false);
    expect(answer.data.placements).toEqual([]);
    for (const path of ['/', '/games', `/games/${testGame().slug}`, '/blog', `/blog/${postSlug}`]) {
      await page.goto(path);
      await expect(page.locator('[data-ad-placement]'), path).toHaveCount(0);
      await expect(page.getByText('Advertisement', { exact: true }), path).toHaveCount(0);
    }

    // No pre-game advert: Play goes straight to the game.
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    await page.goto(`/games/${testGame().slug}`);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    const frame = await gameFrameOf(page);
    await expect(page.getByRole('region', { name: 'Advertisement' })).toHaveCount(0);

    // A game that asks for an ad mid-game is told at once that none is available, with no pause.
    await startGameAd(frame, 'interstitial');
    expect(await gameAdAnswer(frame)).toEqual({
      status: 'unavailable',
      rewarded: false,
      events: [],
    });
    await expect(page.getByRole('region', { name: 'Advertisement' })).toHaveCount(0);
  });

  test('a provider script that is blocked or hangs never stops the page or the game (P5-FE-14)', async ({
    page,
    baseURL,
  }) => {
    await setAdsSettings({ adsEnabled: true, testMode: false, preGameAdsEnabled: false });
    await enableOnlyPlacements([]);
    await enableAdsense(['game_below_player']);
    await setConsentSettings({ requireConsent: false, tool: 'NONE' });
    await refreshAds(page.request);
    await serveExample(page, testGame(), new URL(baseURL ?? '').origin);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    // Blocked, as an ad blocker blocks it: the slot is given up.
    // A window tall enough that the slot is near it from the start, so it asks for its ad at once.
    await page.setViewportSize({ width: 1440, height: 2400 });
    await page.route(ADSBYGOOGLE, (route) => route.abort('blockedbyclient'));
    expect(await layoutShiftOf(page, `/games/${testGame().slug}`)).toBeLessThan(0.1);
    await expect(shownSlots(page)).toHaveCount(0);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );

    // No ad: Google's tag answers `unfilled`, and the slot is given up (P5-FE-07).
    await page.unroute(ADSBYGOOGLE);
    await page.route(ADSBYGOOGLE, (route) =>
      route.fulfill({ body: UNFILLED_ADSBYGOOGLE, contentType: 'text/javascript' }),
    );
    expect(await layoutShiftOf(page, `/games/${testGame().slug}`)).toBeLessThan(0.1);
    await expect(shownSlots(page)).toHaveCount(0);

    // Hanging: the slot keeps its space while it waits, and the game plays all the same; at the time
    // limit (10 s) the slot is given up.
    await page.unroute(ADSBYGOOGLE);
    await page.route(ADSBYGOOGLE, () => new Promise<void>(() => undefined));
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'waiting');
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
    await expect(shownSlots(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
    expect(errors).toEqual([]);
  });
});
