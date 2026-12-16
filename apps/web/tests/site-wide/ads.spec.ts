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
import { expect, test, type Locator, type Page } from '@playwright/test';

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
import { revalidateWebsiteTags } from '../support/cache-refresh';
import { withClient } from '../support/database';
import { refreshGame, requireExample, serveExample } from '../support/example-game';
import { createDraftGame, publishGame, removeGame, type TestGame } from '../support/game-state';

/** The API the website reads, as `playwright.config.ts` starts it. */
const API_ORIGIN = 'http://localhost:4000';
const ADS_TXT = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n';
const ADSBYGOOGLE = '**/pagead/js/adsbygoogle.js*';
/**
 * Google's tag, faked: it marks every unit it is asked to fill as filled, as the real tag does with
 * `data-ad-status`. Nothing reaches Google.
 */
const FAKE_ADSBYGOOGLE = `(function () {
  function mark() {
    document.querySelectorAll('ins.adsbygoogle:not([data-ad-status])').forEach(function (unit) {
      unit.setAttribute('data-ad-status', 'filled');
    });
  }
  window.adsbygoogle = { push: function () { setTimeout(mark, 0); }, requestNonPersonalizedAds: 0 };
  mark();
})();`;

let snapshot: AdsSnapshot | undefined;
let game: TestGame | undefined;
let postSlug = '';

function slotOf(page: Page, placement: string): Locator {
  return page.locator(`[data-ad-placement="${placement}"]`);
}

function boxOf(page: Page, placement: string): Locator {
  return slotOf(page, placement).getByTestId('ad-box');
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

/** The page's cumulative layout shift, read once the page has settled. */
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
    game = await createDraftGame();
    await publishGame(game);
    await refreshGame(request, game.slug);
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

  test.afterAll(async ({ request }) => {
    if (snapshot !== undefined) {
      await restoreAds(request, snapshot);
      snapshot = undefined;
    }
    if (game !== undefined) {
      await removeGame(game);
      game = undefined;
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
    await infeed.scrollIntoViewIfNeeded();
    await expect(slotOf(page, 'category_infeed')).toHaveAttribute('data-ad-state', 'filled');
    const infeedBounds = await boundsOf(infeed);
    expect(infeedBounds.height).toBe(90);
    expect(infeedBounds.width).toBeLessThanOrEqual(970);
    const pagination = await boundsOf(page.getByRole('navigation', { name: 'Pagination' }));
    expect(pagination.top - infeedBounds.bottom).toBeGreaterThanOrEqual(24);

    // The game page: under the player, at least 24px from the action bar, and the side column.
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'filled');
    const below = await boundsOf(boxOf(page, 'game_below_player'));
    expect(below.height).toBe(90);
    expect(below.width).toBeLessThanOrEqual(728);
    const restart = await boundsOf(page.getByRole('button', { name: 'Restart the game' }));
    expect(below.top - restart.bottom).toBeGreaterThanOrEqual(24);
    const sidebar = await boundsOf(boxOf(page, 'game_sidebar'));
    expect(sidebar).toMatchObject({ width: 300, height: 250 });

    // The blog: under the post list, and under a post's text.
    await page.goto('/blog');
    await boxOf(page, 'blog_list_infeed').scrollIntoViewIfNeeded();
    await expect(slotOf(page, 'blog_list_infeed')).toHaveAttribute('data-ad-state', 'filled');
    await page.goto(`/blog/${postSlug}`);
    await boxOf(page, 'blog_post_bottom').scrollIntoViewIfNeeded();
    await expect(slotOf(page, 'blog_post_bottom')).toHaveAttribute('data-ad-state', 'filled');

    expect(await violations()).toEqual([]);

    // A phone gets the phone size.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/games/${testGame().slug}`);
    const phone = await boundsOf(boxOf(page, 'game_below_player'));
    expect(phone.height).toBe(100);
    expect(phone.width).toBeLessThanOrEqual(320);
  });

  test('pages with filled slots do not move as they load', async ({ page, baseURL }) => {
    await turnOnTestMode(page, baseURL ?? '', { delayMs: 300 });
    expect(await layoutShiftOf(page, `/games/${testGame().slug}`)).toBeLessThan(0.1);
    expect(await layoutShiftOf(page, '/')).toBeLessThan(0.1);
  });

  test('a slot the provider cannot fill collapses, label and box together', async ({
    page,
    baseURL,
  }) => {
    await turnOnTestMode(page, baseURL ?? '', { display: 'unfilled', delayMs: 0 });
    await page.goto(`/games/${testGame().slug}`);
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
    await expect(slotOf(page, 'game_below_player')).toHaveCount(0);
    expect(asked).toEqual([]);

    // "Cookie settings" in the footer opens the banner again.
    await page.getByRole('button', { name: 'Cookie settings' }).click();
    await banner.getByRole('button', { name: 'Accept all' }).click();
    await page.reload();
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
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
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

    // Blocked, as an ad blocker blocks it: the slot collapses.
    await page.route(ADSBYGOOGLE, (route) => route.abort('blockedbyclient'));
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_below_player')).toHaveCount(0);
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );

    // Hanging: the slot keeps its space while it waits, and the game plays all the same.
    await page.unroute(ADSBYGOOGLE);
    await page.route(ADSBYGOOGLE, () => new Promise<void>(() => undefined));
    await page.goto(`/games/${testGame().slug}`);
    await expect(slotOf(page, 'game_below_player')).toHaveAttribute('data-ad-state', 'waiting');
    await page.getByRole('button', { name: `Play ${testGame().title}` }).click();
    await expect(page.frameLocator('iframe').locator('html')).toHaveAttribute(
      'data-game-state',
      'ready',
    );
    expect(errors).toEqual([]);
  });
});
