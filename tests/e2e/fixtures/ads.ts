/**
 * Advertising in the end-to-end scenarios (P5-PL-04). The ad settings, placements and providers are the
 * whole site's, so the scenarios that change them run in "Site-wide Chromium" (playwright.config.ts), take
 * a snapshot first and put it back after every test, so no other test ever sees an ad. The helpers are the
 * website's own (`@web-tests/ads-state`, `@web-tests/ad-fakes`), pointed at the test website.
 *
 * Google is never reached: a test answers Google's script itself with `page.route`, and every other
 * request bound for a Google ad host is stopped and recorded, and fails the test (`expectGoogleUntouched`).
 */
import {
  expect,
  request as newRequest,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil } from '@admin-tests/hydration';
import { mediaIdOf, PROCESSED_TIMEOUT_MS } from '@admin-tests/media-library';
import { stopGoogleAdHosts } from '@web-tests/ad-fakes';
import {
  enableOnlyPlacements,
  refreshAds,
  restoreAds,
  setAdsSettings,
  snapshotAds,
  type AdsSnapshot,
} from '@web-tests/ads-state';
import { withClient } from '@web-tests/database';
import { solidColourPng } from '@zappyo/test-fixtures';

import { WEB_TEST_ORIGIN } from './website';

/** Requests to the test website itself: its cache refreshes and the reads that warm its data cache. */
export async function websiteRequest(): Promise<APIRequestContext> {
  return newRequest.newContext({ baseURL: WEB_TEST_ORIGIN });
}

/** Remembers what a test found bound for Google; `expectGoogleUntouched` fails the test on any. */
const reachedGoogleBy = new WeakMap<BrowserContext, string[]>();

/** Stops every request of the context bound for a Google ad host that the test did not answer itself. */
export async function guardGoogle(context: BrowserContext): Promise<void> {
  reachedGoogleBy.set(context, await stopGoogleAdHosts(context));
}

export function expectGoogleUntouched(context: BrowserContext): void {
  expect(reachedGoogleBy.get(context) ?? [], 'requests bound for Google').toEqual([]);
}

export { snapshotAds, type AdsSnapshot };

/**
 * The start of an ad scenario: ads on, test mode and the pre-game advert off, every placement hidden and
 * the internal promotions provider off, so what the scenario turns on is all the website shows.
 */
export async function startWithNoAds(): Promise<void> {
  await setAdsSettings({ adsEnabled: true, testMode: false, preGameAdsEnabled: false });
  await enableOnlyPlacements([]);
  await withClient(async (client) => {
    await client.query(
      `update ad_providers set is_enabled = false, updated_at = now() where key = 'internal_promo'`,
    );
  });
  await refreshTestWebsiteAds();
}

/**
 * Turns our own promotions on and lets them fill this placement on every device, shown, so a campaign is
 * all it needs. The panel's screens for this are driven by the first test of scenario 19.
 */
export async function fillWithOurPromotions(placementKey: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update ad_providers set is_enabled = true, updated_at = now() where key = 'internal_promo'`,
    );
    await client.query(
      `update ad_placements set is_enabled = true, filled_by = 'internal_promo',
         devices = '{DESKTOP,PHONE}', updated_at = now()
       where key = $1`,
      [placementKey],
    );
  });
  await refreshTestWebsiteAds();
}

/** Makes the API's and the test website's cached ad data stale, as an admin save does. */
export async function refreshTestWebsiteAds(): Promise<void> {
  const website = await websiteRequest();
  try {
    await refreshAds(website);
  } finally {
    await website.dispose();
  }
}

/**
 * Deletes the campaigns of these names (their placements go with them), then puts every ad setting,
 * placement and provider back, and refreshes the website, so the next test sees no ad.
 */
export async function restoreAdsAfterTest(
  snapshot: AdsSnapshot,
  campaignNames: readonly string[],
): Promise<void> {
  await withClient(async (client) => {
    await client.query('delete from ad_campaigns where name = any($1::text[])', [campaignNames]);
  });
  const website = await websiteRequest();
  try {
    await restoreAds(website, snapshot);
  } finally {
    await website.dispose();
  }
}

/**
 * Uploads a 728 × 90 PNG, the size of a leaderboard, from the media library (the library must be open),
 * and returns its id once the worker has processed it.
 */
export async function uploadBannerImage(page: Page, name: string): Promise<string> {
  const chooser = await clickUntil(page.getByRole('button', { name: 'Choose image' }), () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({
    name,
    mimeType: 'image/png',
    buffer: solidColourPng(728, 90, [30, 90, 200, 255]),
  });
  const details = page.getByRole('dialog', { name });
  await expect(details).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
  await expect(details.getByText('Ready')).toBeVisible();
  return mediaIdOf(page, name);
}
