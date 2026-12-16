import { describe, expect, it } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import {
  consentStateFromReading,
  consentStateFromSignals,
  readConsentSignals,
  type ConsentSignals,
} from './consent-signals';

const ALL_GRANTED: ConsentSignals = {
  ad_storage: 'granted',
  ad_user_data: 'granted',
  ad_personalization: 'granted',
  analytics_storage: 'granted',
};

describe('consentStateFromSignals', () => {
  it('allows everything when every signal is granted', () => {
    expect(consentStateFromSignals(ALL_GRANTED)).toEqual(FULL_CONSENT);
  });

  it('allows non-personalised ads when only ad storage is granted', () => {
    expect(
      consentStateFromSignals({
        ...ALL_GRANTED,
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      }),
    ).toEqual({ adsAllowed: true, personalisedAdsAllowed: false, analyticsAllowed: false });
    expect(
      consentStateFromSignals({ ...ALL_GRANTED, ad_user_data: 'denied' }).personalisedAdsAllowed,
    ).toBe(false);
  });

  it('never allows personalised ads without ad storage', () => {
    expect(consentStateFromSignals({ ...ALL_GRANTED, ad_storage: 'denied' })).toEqual({
      adsAllowed: false,
      personalisedAdsAllowed: false,
      analyticsAllowed: true,
    });
  });
});

describe('readConsentSignals', () => {
  it('reads missing or unknown values as denied', () => {
    expect(readConsentSignals({ ad_storage: 'granted', analytics_storage: 'yes' })).toEqual({
      status: 'answered',
      signals: {
        ad_storage: 'granted',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      },
    });
  });

  it('treats an answer that is not an object as a failed tool', () => {
    for (const raw of [undefined, null, 'granted', 42]) {
      expect(readConsentSignals(raw)).toEqual({ status: 'failed' });
    }
  });
});

describe('consentStateFromReading', () => {
  it('gives nothing while the visitor has not answered, or when the tool failed', () => {
    expect(consentStateFromReading({ status: 'pending' })).toEqual(NO_CONSENT);
    expect(consentStateFromReading({ status: 'failed' })).toEqual(NO_CONSENT);
  });

  it('gives what an answer allows', () => {
    expect(consentStateFromReading({ status: 'answered', signals: ALL_GRANTED })).toEqual(
      FULL_CONSENT,
    );
  });
});
