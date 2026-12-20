/**
 * P8-FE-13: Cookiebot as the consent tool, with every ad switched off (the owner launches without ads) and
 * Google Analytics set. No test ever reaches Cookiebot, Google or Cloudflare: Cookiebot's script is answered
 * by a small fake (`FAKE_COOKIEBOT`) that keeps `window.Cookiebot` and fires the same window events as the
 * real one (www.cookiebot.com/en/developer/), with a two-button banner; Cookiebot's other hosts are
 * stopped and recorded; the Google tag is answered by an empty script. The settings are written as an
 * admin save writes them, so these tests run in "Site-wide Chromium", and the stored groups are put back.
 */
import type { Page, Response } from '@playwright/test';

import {
  refreshAds,
  restoreAds,
  setAdsSettings,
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
import { consentModeUpdates, fakeGoogleTag, googlePageViews } from '../support/google-tag-fake';

const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';
const MEASUREMENT_ID = 'G-TEST1234';
/** Every Cookiebot host the policy names, and its image host. */
const COOKIEBOT_HOSTS = /^https:\/\/(consent|consentcdn|imgsct)\.cookiebot\.(com|eu)\//;
const COOKIEBOT_SCRIPT = 'https://consent.cookiebot.com/uc.js';

/**
 * Cookiebot's script, faked. Like the real one it reads its own tag (`data-cbid`, nonce), keeps the answer
 * in `window.Cookiebot` (`hasResponse`, `consent.statistics`, `consent.marketing`), offers `renew()`, and
 * fires `CookiebotOnLoad`, then `CookiebotOnAccept` or `CookiebotOnDecline` and `CookiebotOnConsentReady`
 * after each answer. Its banner is built with DOM calls only (no inline style), as the policy requires.
 */
const FAKE_COOKIEBOT = `(function () {
  var tag = document.currentScript;
  var banner = document.createElement('div');
  var cookiebot = {
    hasResponse: false,
    consented: false,
    declined: false,
    consent: { necessary: true, preferences: false, statistics: false, marketing: false },
    loadedWith: { cbid: tag && tag.getAttribute('data-cbid'), hasNonce: Boolean(tag && tag.nonce) },
    renew: function () {
      cookiebot.hasResponse = false;
      document.body.appendChild(banner);
    },
  };
  function fire(name) {
    window.dispatchEvent(new Event(name));
  }
  function answer(statistics, marketing) {
    cookiebot.hasResponse = true;
    cookiebot.consented = statistics || marketing;
    cookiebot.declined = !cookiebot.consented;
    cookiebot.consent.statistics = statistics;
    cookiebot.consent.marketing = marketing;
    banner.remove();
    fire(cookiebot.consented ? 'CookiebotOnAccept' : 'CookiebotOnDecline');
    fire('CookiebotOnConsentReady');
  }
  function button(label, onClick) {
    var element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', onClick);
    banner.appendChild(element);
  }
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', 'Fake Cookiebot');
  button('Allow all', function () { answer(true, true); });
  button('Use necessary cookies only', function () { answer(false, false); });
  window.Cookiebot = cookiebot;
  document.body.appendChild(banner);
  fire('CookiebotOnLoad');
})();`;

let analytics: AnalyticsSettingsSnapshot | undefined;
let ads: AdsSnapshot | undefined;

/** The requests the page made to Cookiebot: its script, and anything else. */
type CookiebotRequests = { scripts: string[]; others: string[] };

/** Answers Cookiebot's script with the fake; stops and records every other request to Cookiebot. */
async function fakeCookiebot(page: Page): Promise<CookiebotRequests> {
  const asked: CookiebotRequests = { scripts: [], others: [] };
  await page.route(COOKIEBOT_HOSTS, (route) => {
    const url = route.request().url();
    if (url === COOKIEBOT_SCRIPT) {
      asked.scripts.push(url);
      return route.fulfill({ body: FAKE_COOKIEBOT, contentType: 'text/javascript' });
    }
    asked.others.push(url);
    return route.abort();
  });
  return asked;
}

/** The sources of one directive of the page's policy. */
function policySources(response: Response | null, directive: string): string[] {
  const policy = response?.headers()['content-security-policy'] ?? '';
  const [, ...sources] =
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/u))
      .find(([name]) => name === directive) ?? [];
  return sources;
}

/** What the fake read from its own script tag. */
async function loadedWith(page: Page): Promise<unknown> {
  return page.evaluate((): unknown => {
    const cookiebot: unknown = Reflect.get(window, 'Cookiebot');
    return typeof cookiebot === 'object' && cookiebot !== null
      ? Reflect.get(cookiebot, 'loadedWith')
      : null;
  });
}

/** The last Consent Mode update's analytics signal, or `none` before the first. */
async function lastAnalyticsSignal(page: Page): Promise<string> {
  const updates = await consentModeUpdates(page);
  const last = updates.at(-1);
  if (last === undefined) {
    return 'none';
  }
  return String(Reflect.get(JSON.parse(last) ?? {}, 'analytics_storage'));
}

test.describe('Cookiebot as the consent tool', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ request }) => {
    analytics = await snapshotAnalyticsSettings();
    ads = await snapshotAds();
    await storeSettings('analytics', { googleAnalyticsMeasurementId: MEASUREMENT_ID });
    await setAdsSettings({ adsEnabled: false, offReason: 'Launching without ads' });
    await setConsentSettings({
      requireConsent: true,
      tool: 'COOKIEBOT',
      toolId: DOMAIN_GROUP_ID,
      withoutConsent: 'NO_PROVIDER_ADS',
    });
    await refreshAds(request);
    await refreshSettings(request);
  });

  test.afterAll(async ({ request }) => {
    if (analytics !== undefined) {
      await restoreAnalyticsSettings(analytics);
      analytics = undefined;
    }
    if (ads !== undefined) {
      await restoreAds(request, ads);
      ads = undefined;
    }
    await refreshAds(request);
    await refreshSettings(request);
  });

  test('loads Cookiebot with its id and nonce, and nothing of Google until the visitor answers', async ({
    page,
  }) => {
    const cookiebot = await fakeCookiebot(page);
    const google = await fakeGoogleTag(page);
    const response = await page.goto('/');

    const tag = page.locator('script#Cookiebot');
    await expect(tag).toHaveAttribute('src', COOKIEBOT_SCRIPT);
    await expect(tag).toHaveAttribute('data-cbid', DOMAIN_GROUP_ID);
    await expect(tag).toHaveAttribute('data-blockingmode', 'none');
    await expect(tag).toHaveAttribute('data-consentmode', 'disabled');
    const banner = page.getByRole('dialog', { name: 'Fake Cookiebot' });
    await expect(banner).toBeVisible();
    expect(await loadedWith(page)).toEqual({ cbid: DOMAIN_GROUP_ID, hasNonce: true });
    // The policy names Cookiebot's hosts, with ads switched off.
    expect(policySources(response, 'script-src')).toEqual(
      expect.arrayContaining(['https://consent.cookiebot.com', 'https://consentcdn.cookiebot.com']),
    );
    expect(policySources(response, 'frame-src')).toContain('https://consentcdn.cookiebot.com');
    // No ad at all, and no stub banner.
    await expect(page.locator('[data-ad-placement]')).toHaveCount(0);
    await expect(page.getByRole('region', { name: /test banner/ })).toHaveCount(0);

    await banner.getByRole('button', { name: 'Use necessary cookies only' }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => lastAnalyticsSignal(page)).toBe('denied');
    await page.getByRole('contentinfo').getByRole('link', { name: 'All games' }).click();
    await expect(page).toHaveURL('/games');
    await expect(page.locator('script[data-google-analytics]')).toHaveCount(0);
    expect(google).toEqual([]);
    expect(cookiebot).toEqual({ scripts: [COOKIEBOT_SCRIPT], others: [] });
  });

  test('accepting loads Google Analytics; withdrawing in Cookie settings stops it', async ({
    page,
  }) => {
    const cookiebot = await fakeCookiebot(page);
    const google = await fakeGoogleTag(page);
    const ours = await captureAnalytics(page);
    await page.goto('/');
    const banner = page.getByRole('dialog', { name: 'Fake Cookiebot' });
    await banner.getByRole('button', { name: 'Allow all' }).click();

    await expect(page.locator('script[data-google-analytics]')).toHaveAttribute(
      'src',
      `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`,
    );
    await expect.poll(() => google.length).toBe(1);
    await expect.poll(() => googlePageViews(page)).toHaveLength(1);
    expect(await lastAnalyticsSignal(page)).toBe('granted');

    // Withdrawn through the footer's Cookie settings, which opens Cookiebot again.
    await page.getByRole('contentinfo').getByRole('button', { name: 'Cookie settings' }).click();
    await banner.getByRole('button', { name: 'Use necessary cookies only' }).click();
    await expect.poll(() => lastAnalyticsSignal(page)).toBe('denied');
    await page.getByRole('contentinfo').getByRole('link', { name: 'All games' }).click();
    await expect(page).toHaveURL('/games');
    // Our own analytics (no consent needed) counted /games, so the page view had its turn …
    await expect
      .poll(() => pageViewsOf(ours.events).some((view) => view.startsWith('/games ')))
      .toBe(true);
    // … and Google Analytics did not: it stopped counting with the withdrawal.
    expect(await googlePageViews(page)).toHaveLength(1);
    expect(cookiebot).toEqual({ scripts: [COOKIEBOT_SCRIPT], others: [] });
  });
});
