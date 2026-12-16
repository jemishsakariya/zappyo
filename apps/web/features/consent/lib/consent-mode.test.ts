import { describe, expect, it } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import {
  buildConsentModeDefaultScript,
  CONSENT_MODE_DENIED,
  consentModeSignalsOf,
} from './consent-mode';

describe('buildConsentModeDefaultScript', () => {
  it('denies every storage type by default, before anything else runs', () => {
    expect(buildConsentModeDefaultScript()).toBe(
      'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}' +
        `gtag('consent','default',{"ad_storage":"denied","ad_user_data":"denied","ad_personalization":"denied","analytics_storage":"denied","wait_for_update":500});`,
    );
  });
});

describe('consentModeSignalsOf', () => {
  it('says the same as the consent state', () => {
    expect(consentModeSignalsOf(NO_CONSENT)).toEqual(CONSENT_MODE_DENIED);
    expect(consentModeSignalsOf(FULL_CONSENT)).toEqual({
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'granted',
    });
    expect(
      consentModeSignalsOf({
        adsAllowed: true,
        personalisedAdsAllowed: false,
        analyticsAllowed: false,
      }),
    ).toEqual({ ...CONSENT_MODE_DENIED, ad_storage: 'granted' });
  });
});
