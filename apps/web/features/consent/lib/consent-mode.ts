/*
 * Google Consent Mode (ads-and-consent.md section 6, step 1): before any other script, the page sets
 * every storage type to `denied`. The tool then updates what the visitor allows. The snippet is inline, so
 * the page renders it with the request's nonce (`x-nonce`) when the consent tool is wired (P5-FE-06).
 */
import type { ConsentState } from '@zappyo/ad-providers';

import type { ConsentSignals } from './consent-signals';

/** How long Google's tags wait for the tool's update before they use the defaults, in milliseconds. */
export const CONSENT_MODE_WAIT_FOR_UPDATE_MS = 500;

/** Every storage type denied: the defaults before the visitor chooses. */
export const CONSENT_MODE_DENIED: ConsentSignals = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};

/** The Consent Mode values that say the same as a `ConsentState`, for the tool's `update` call. */
export function consentModeSignalsOf(state: ConsentState): ConsentSignals {
  const value = (isGranted: boolean): 'granted' | 'denied' => (isGranted ? 'granted' : 'denied');
  return {
    ad_storage: value(state.adsAllowed),
    ad_user_data: value(state.personalisedAdsAllowed),
    ad_personalization: value(state.personalisedAdsAllowed),
    analytics_storage: value(state.analyticsAllowed),
  };
}

/**
 * The inline script that sets the Consent Mode defaults: `dataLayer`, `gtag`, and `gtag('consent',
 * 'default', …)` with every storage type denied. Built only from constants, so nothing can be injected.
 */
export function buildConsentModeDefaultScript(): string {
  const defaults = { ...CONSENT_MODE_DENIED, wait_for_update: CONSENT_MODE_WAIT_FOR_UPDATE_MS };
  return [
    'window.dataLayer=window.dataLayer||[];',
    'function gtag(){dataLayer.push(arguments);}',
    `gtag('consent','default',${JSON.stringify(defaults)});`,
  ].join('');
}
