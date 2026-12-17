/**
 * P7-FE-01, P7-FE-04 and P7-FE-06: what the admins' settings do to analytics on every page. Collecting
 * switched off sends nothing; Google Analytics loads only with a measurement id and the visitor's consent
 * (the Google tag is answered by a fake here: no test ever reaches Google); a switched-off feature has no
 * control on the game page. The settings are written as an admin save writes them, so these tests run in
 * "Site-wide Chromium", and the stored groups are always put back.
 */
import { type Page } from '@playwright/test';

import {
  refreshAds,
  restoreAds,
  setConsentSettings,
  snapshotAds,
  type AdsSnapshot,
} from '../support/ads-state';
import {
  captureAnalytics,
  pageViewsOf,
  refreshSettings,
  restoreAnalyticsSettings,
  snapshotAnalyticsSettings,
  storeSettings,
  type AnalyticsSettingsSnapshot,
} from '../support/analytics-state';
import { expect, test } from '../support/csp-test';
import { createDraftGame, publishGame, removeGame, type TestGame } from '../support/game-state';

const MEASUREMENT_ID = 'G-TEST1234';
/** Every request for the Google tag, answered by an empty script. */
const GOOGLE_TAG = 'https://www.googletagmanager.com/**';
/** A batch the test sends itself, after the page's own leaving: once it arrives, anything sent before has too. */
const MARKER_PATH = '/analytics-test-marker';

let settings: AnalyticsSettingsSnapshot | undefined;
let ads: AdsSnapshot | undefined;
let game: TestGame | undefined;

function testGame(): TestGame {
  if (game === undefined) {
    throw new Error('The test game was not made.');
  }
  return game;
}

/** Answers the Google tag with an empty script and records each request. */
async function fakeGoogleTag(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route(GOOGLE_TAG, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: '', contentType: 'text/javascript' });
  });
  return asked;
}

/** The `page_view` commands the page gave Google's tag. */
async function googlePageViews(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layer: unknown = Reflect.get(window, 'dataLayer');
    if (!Array.isArray(layer)) {
      return [];
    }
    // Each entry is the `arguments` of one `gtag(…)` call.
    return layer.flatMap((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null) {
        return [];
      }
      const isPageView = Reflect.get(entry, 0) === 'event' && Reflect.get(entry, 1) === 'page_view';
      return isPageView ? [JSON.stringify(Reflect.get(entry, 2))] : [];
    });
  });
}

test.describe('analytics settings', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    settings = await snapshotAnalyticsSettings();
    ads = await snapshotAds();
    game = await createDraftGame();
    await publishGame(game);
  });

  test.afterAll(async ({ request }) => {
    if (settings !== undefined) {
      await restoreAnalyticsSettings(settings);
      settings = undefined;
    }
    if (ads !== undefined) {
      await restoreAds(request, ads);
      ads = undefined;
    }
    if (game !== undefined) {
      await removeGame(game);
      game = undefined;
    }
    await refreshAds(request);
    await refreshSettings(request);
  });

  test('with collecting switched off, pages send no event at all', async ({ page }) => {
    await storeSettings('analytics', { isCollecting: false });
    await refreshSettings(page.request);
    const captured = await captureAnalytics(page);
    await page.goto('/');
    await page.goto('/games');
    // The page's leaving would hand anything waiting to the beacon at once; the marker follows it.
    await page.evaluate(async (path) => {
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
      const marker = {
        events: [
          {
            name: 'page_view',
            occurredAt: new Date().toISOString(),
            properties: { path, pageType: 'OTHER', referrerHost: null },
          },
        ],
      };
      await fetch('/api/v1/analytics/events', { method: 'POST', body: JSON.stringify(marker) });
    }, MARKER_PATH);
    await expect.poll(() => pageViewsOf(captured.events)).toEqual([`${MARKER_PATH} OTHER`]);
    expect(captured.bodies).toHaveLength(1);

    await storeSettings('analytics', { isCollecting: true });
    await refreshSettings(page.request);
    await page.goto('/faq');
    await expect
      .poll(() => pageViewsOf(captured.events))
      .toEqual([`${MARKER_PATH} OTHER`, '/faq FAQ']);
  });

  test('Google Analytics stays away without a measurement id, even with consent', async ({
    page,
  }) => {
    await storeSettings('analytics', { googleAnalyticsMeasurementId: '' });
    await setConsentSettings({ requireConsent: false, tool: 'NONE' });
    await refreshAds(page.request);
    await refreshSettings(page.request);
    const asked = await fakeGoogleTag(page);
    const captured = await captureAnalytics(page);
    await page.goto('/');
    await expect.poll(() => pageViewsOf(captured.events)).toEqual(['/ HOME']);
    await expect(page.locator('script[data-google-analytics]')).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test('Google Analytics loads only after the visitor accepts, and then counts each page', async ({
    page,
  }) => {
    await storeSettings('analytics', { googleAnalyticsMeasurementId: MEASUREMENT_ID });
    await setConsentSettings({
      requireConsent: true,
      tool: 'STUB',
      withoutConsent: 'NO_PROVIDER_ADS',
    });
    await refreshAds(page.request);
    await refreshSettings(page.request);
    const asked = await fakeGoogleTag(page);

    await page.goto('/');
    const banner = page.getByRole('region', { name: 'Cookies and ads (test banner)' });
    await expect(banner).toBeVisible();
    await expect(page.locator('script[data-google-analytics]')).toHaveCount(0);
    expect(asked).toEqual([]);

    await banner.getByRole('button', { name: 'Accept all' }).click();
    await expect(page.locator('script[data-google-analytics]')).toHaveAttribute(
      'src',
      `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`,
    );
    await expect.poll(() => asked.length).toBe(1);
    await expect.poll(() => googlePageViews(page)).toHaveLength(1);
    const [first] = await googlePageViews(page);
    expect(JSON.parse(first ?? '{}')).toMatchObject({
      send_to: MEASUREMENT_ID,
      page_location: new URL('/', page.url()).href,
    });

    await page.getByRole('contentinfo').getByRole('link', { name: 'All games' }).click();
    await expect(page).toHaveURL('/games');
    await expect.poll(() => googlePageViews(page)).toHaveLength(2);
    // Still one tag: it is added once per page load.
    await expect(page.locator('script[data-google-analytics]')).toHaveCount(1);
  });

  test('a feature switched off has no control on the game page', async ({ page }) => {
    await storeSettings('features', { ratings: false, favorites: false, gameReports: false });
    await refreshSettings(page.request);
    await page.goto(`/games/${testGame().slug}`);
    await expect(page.getByRole('button', { name: /share/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Like/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Dislike/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /favorites/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Report a problem' })).toHaveCount(0);

    await storeSettings('features', { ratings: true, favorites: true, gameReports: true });
    await refreshSettings(page.request);
    await page.goto(`/games/${testGame().slug}`);
    await expect(page.getByRole('button', { name: /^Like/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to favorites' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Report a problem' })).toBeVisible();
  });
});
