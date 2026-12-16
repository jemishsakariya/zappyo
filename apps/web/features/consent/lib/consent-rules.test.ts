import { describe, expect, it } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import { effectiveConsent, type ConsentSettings } from './consent-rules';
import { CONSENT_MODE_DENIED } from './consent-mode';
import type { ConsentToolReading } from './consent-signals';

const REQUIRED: ConsentSettings = {
  requireConsent: true,
  tool: 'STUB',
  toolId: null,
  withoutConsent: 'NO_PROVIDER_ADS',
};
const REFUSED: ConsentToolReading = { status: 'answered', signals: CONSENT_MODE_DENIED };
const ACCEPTED: ConsentToolReading = {
  status: 'answered',
  signals: {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted',
  },
};

describe('effectiveConsent', () => {
  it('allows everything where consent is not required', () => {
    expect(effectiveConsent({ ...REQUIRED, requireConsent: false }, { status: 'failed' })).toEqual(
      FULL_CONSENT,
    );
  });

  it('allows nothing before the visitor answers, when the tool fails, or with no tool chosen', () => {
    expect(effectiveConsent(REQUIRED, { status: 'pending' })).toEqual(NO_CONSENT);
    expect(effectiveConsent(REQUIRED, { status: 'failed' })).toEqual(NO_CONSENT);
    expect(effectiveConsent({ ...REQUIRED, tool: 'NONE' }, ACCEPTED)).toEqual(NO_CONSENT);
  });

  it('allows what the visitor accepted', () => {
    expect(effectiveConsent(REQUIRED, ACCEPTED)).toEqual(FULL_CONSENT);
  });

  it('after a refusal, allows no provider ads with NO_PROVIDER_ADS', () => {
    expect(effectiveConsent(REQUIRED, REFUSED)).toEqual(NO_CONSENT);
  });

  it('after a refusal, allows non-personalised ads only with NON_PERSONALISED', () => {
    expect(effectiveConsent({ ...REQUIRED, withoutConsent: 'NON_PERSONALISED' }, REFUSED)).toEqual({
      adsAllowed: true,
      personalisedAdsAllowed: false,
      analyticsAllowed: false,
    });
  });

  it('keeps analytics as the visitor chose after a refusal of ads', () => {
    const analyticsOnly: ConsentToolReading = {
      status: 'answered',
      signals: { ...CONSENT_MODE_DENIED, analytics_storage: 'granted' },
    };
    expect(effectiveConsent(REQUIRED, analyticsOnly)).toEqual({
      adsAllowed: false,
      personalisedAdsAllowed: false,
      analyticsAllowed: true,
    });
  });
});
