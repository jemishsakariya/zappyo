/**
 * The website's analytics, wired to the real browser (P7-FE-01): batches go to `POST /api/v1/analytics/events`
 * through the analytics service, and the page's leaving (`pagehide`, or the tab hidden) hands what waits to
 * `sendBeacon`. Every feature records an event with `trackEvent`; the root layout's `AnalyticsRoot` calls
 * `startAnalytics` with the settings.
 */
import { beaconAnalyticsBatch, sendAnalyticsBatch } from '@/services/analytics.service';

import { createAnalyticsPage, type AnalyticsEnvironment } from './analytics-page';
import { isAutomatedBrowser } from './analytics-gate';
import { readPrivacySignals } from './tab-identity';

/** Calls `callback` when a prerendered page is opened, or at once for a page that is shown. */
function whenShown(callback: () => void): void {
  if (Reflect.get(document, 'prerendering') !== true) {
    callback();
    return;
  }
  document.addEventListener('prerenderingchange', callback, { once: true });
}

function onLeave(callback: () => void): void {
  window.addEventListener('pagehide', callback);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      callback();
    }
  });
}

/** What this browser says, read when analytics starts. */
function readBrowserEnvironment(): AnalyticsEnvironment {
  return {
    isAutomated: isAutomatedBrowser(navigator),
    privacy: readPrivacySignals(navigator, window),
    arrival: {
      referrer: document.referrer,
      search: window.location.search,
      ownHost: window.location.hostname,
    },
    onLeave,
    whenShown,
  };
}

const page = createAnalyticsPage({
  transport: { send: sendAnalyticsBatch, beacon: beaconAnalyticsBatch },
  readEnvironment: readBrowserEnvironment,
});

/** Records one analytics event. Never throws; sends nothing when this page does not count. */
export const trackEvent = page.trackEvent;

/** Decides whether this page sends events (once, from the root layout). */
export const startAnalytics = page.startAnalytics;

/** Sends what waits now, as the page goes away (the player's session of a closed tab). */
export const flushAnalytics = page.flushAnalytics;
