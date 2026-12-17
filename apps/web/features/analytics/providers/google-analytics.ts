/**
 * The optional Google Analytics adapter (P7-FE-06; kyp/frontend/ads-and-consent.md section 6). It loads the
 * Google tag only when an admin has set a measurement id and the visitor's consent allows analytics
 * (`analyticsAllowed`); before that the page makes no request to Google at all. The Consent Mode defaults
 * (`consent-mode-script.tsx`) and updates (`ConsentProvider`) already speak to the same `gtag`. Page views
 * are sent by us, on every navigation, with the path only (no query string).
 */
import type { ConsentState } from '@zappyo/ad-providers';

import { GOOGLE_TAG_ORIGIN } from '@/lib/google-analytics-csp';

/** `gtag(…)`: the function the Consent Mode script puts on the page. */
export type Gtag = (...parameters: unknown[]) => void;

/** The attribute that marks our Google tag, so it is added once. */
export const GOOGLE_TAG_ATTRIBUTE = 'data-google-analytics';

/** Where the Google tag for a measurement id is loaded from. */
export function googleTagUrl(measurementId: string): string {
  return `${GOOGLE_TAG_ORIGIN}/gtag/js?id=${encodeURIComponent(measurementId)}`;
}

/** Whether Google Analytics may load: an id, and the visitor's settled consent allows analytics. */
export function isGoogleAnalyticsAllowed(
  measurementId: string | null,
  consent: ConsentState,
  isConsentSettled: boolean,
): boolean {
  return measurementId !== null && isConsentSettled && consent.analyticsAllowed;
}

/** The page's `gtag`, or `null` when the Consent Mode script did not run. */
export function pageGtag(page: Window): Gtag | null {
  const gtag: unknown = Reflect.get(page, 'gtag');
  if (typeof gtag !== 'function') {
    return null;
  }
  return (...parameters: unknown[]): void => {
    Reflect.apply(gtag, page, parameters);
  };
}

/**
 * Adds the Google tag once and configures it without its own page view (we send them, on navigation).
 * Does nothing when the tag is already on the page.
 */
export function loadGoogleAnalytics(measurementId: string, page: Document, gtag: Gtag): void {
  if (page.querySelector(`script[${GOOGLE_TAG_ATTRIBUTE}]`) !== null) {
    return;
  }
  gtag('js', new Date());
  gtag('config', measurementId, { send_page_view: false });
  const script = page.createElement('script');
  script.async = true;
  script.src = googleTagUrl(measurementId);
  script.setAttribute(GOOGLE_TAG_ATTRIBUTE, measurementId);
  page.head.append(script);
}

/** Sends one page view to Google Analytics: the page's address without its query string, and its title. */
export function sendGooglePageView(
  gtag: Gtag,
  measurementId: string,
  location: Pick<Location, 'origin' | 'pathname'>,
  title: string,
): void {
  gtag('event', 'page_view', {
    send_to: measurementId,
    page_location: `${location.origin}${location.pathname}`,
    page_title: title,
  });
}
