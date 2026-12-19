import { describe, expect, it, vi } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import { CONSENT_MODE_DENIED } from './consent-mode';
import { consentStateFromReading } from './consent-signals';
import {
  COOKIEBOT_EVENTS,
  cookiebotDomainGroupIdOf,
  cookiebotReading,
  cookiebotSignals,
  createCookiebotConsentAdapter,
  type CookiebotHost,
} from './cookiebot';

const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';

/** What `window.Cookiebot` holds once the visitor has answered. */
function answered(statistics: boolean, marketing: boolean) {
  return {
    hasResponse: true,
    consent: { necessary: true, preferences: false, statistics, marketing },
  };
}

/** A window with a `Cookiebot` the test sets, and its event listeners. */
function fakeHost(initial: unknown = undefined) {
  const target = new EventTarget();
  const state = { cookiebot: initial };
  const host: CookiebotHost = {
    readCookiebot: () => state.cookiebot,
    addEventListener: (type, listener) => {
      target.addEventListener(type, listener);
    },
    removeEventListener: (type, listener) => {
      target.removeEventListener(type, listener);
    },
  };
  return {
    host,
    state,
    fire: (type: string) => target.dispatchEvent(new Event(type)),
  };
}

describe('cookiebotDomainGroupIdOf', () => {
  it('keeps a real Domain Group ID and drops anything else', () => {
    expect(cookiebotDomainGroupIdOf(DOMAIN_GROUP_ID)).toBe(DOMAIN_GROUP_ID);
    expect(cookiebotDomainGroupIdOf(null)).toBeNull();
    expect(cookiebotDomainGroupIdOf('site-id')).toBeNull();
    expect(cookiebotDomainGroupIdOf(`${DOMAIN_GROUP_ID}" onload="alert(1)`)).toBeNull();
  });
});

describe('cookiebotSignals', () => {
  it('maps statistics to analytics, and marketing to ads and personalised ads', () => {
    expect(
      consentStateFromReading({
        status: 'answered',
        signals: cookiebotSignals({ statistics: true, marketing: true }),
      }),
    ).toEqual(FULL_CONSENT);
    expect(cookiebotSignals({ statistics: false, marketing: false })).toEqual(CONSENT_MODE_DENIED);
    expect(cookiebotSignals({ statistics: true, marketing: false })).toEqual({
      ...CONSENT_MODE_DENIED,
      analytics_storage: 'granted',
    });
    expect(cookiebotSignals({ statistics: false, marketing: true })).toEqual({
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'denied',
    });
  });
});

describe('cookiebotReading', () => {
  it('is pending before Cookiebot has run and while the visitor has not answered', () => {
    expect(cookiebotReading(undefined)).toEqual({ status: 'pending' });
    expect(cookiebotReading(null)).toEqual({ status: 'pending' });
    expect(cookiebotReading({ ...answered(true, true), hasResponse: false })).toEqual({
      status: 'pending',
    });
  });

  it('is a failed tool when the object is not Cookiebot’s', () => {
    for (const strange of ['Cookiebot', 42, {}, { hasResponse: 'yes', consent: {} }]) {
      expect(cookiebotReading(strange)).toEqual({ status: 'failed' });
    }
  });

  it('gives what the visitor allowed', () => {
    expect(consentStateFromReading(cookiebotReading(answered(true, true)))).toEqual(FULL_CONSENT);
    expect(consentStateFromReading(cookiebotReading(answered(false, false)))).toEqual(NO_CONSENT);
    expect(consentStateFromReading(cookiebotReading(answered(true, false)))).toEqual({
      adsAllowed: false,
      personalisedAdsAllowed: false,
      analyticsAllowed: true,
    });
  });
});

describe('the Cookiebot adapter', () => {
  it('reads again after each of Cookiebot’s events, until the listener stops', () => {
    const { host, state, fire } = fakeHost();
    const adapter = createCookiebotConsentAdapter(host);
    expect(adapter.tool).toBe('COOKIEBOT');
    const statuses: string[] = [];
    const stop = adapter.subscribe((reading) => {
      statuses.push(
        reading.status === 'answered' ? reading.signals.analytics_storage : reading.status,
      );
    });

    state.cookiebot = { ...answered(false, false), hasResponse: false };
    fire('CookiebotOnLoad');
    state.cookiebot = answered(true, true);
    fire('CookiebotOnAccept');
    state.cookiebot = answered(false, false);
    fire('CookiebotOnDecline');
    state.cookiebot = answered(true, false);
    fire('CookiebotOnConsentReady');
    stop();
    for (const event of COOKIEBOT_EVENTS) {
      fire(event);
    }
    expect(statuses).toEqual(['pending', 'granted', 'denied', 'granted']);
  });

  it('gives the same reading object while the answer has not changed', () => {
    const { host, state } = fakeHost(answered(true, false));
    const adapter = createCookiebotConsentAdapter(host);
    const first = adapter.read();
    state.cookiebot = answered(true, false);
    expect(adapter.read()).toBe(first);
    state.cookiebot = answered(true, true);
    expect(adapter.read()).not.toBe(first);
  });

  it('reads an answer Cookiebot gave before anyone listened', () => {
    const { host } = fakeHost(answered(true, true));
    expect(consentStateFromReading(createCookiebotConsentAdapter(host).read())).toEqual(
      FULL_CONSENT,
    );
  });

  it('reads as a failed tool when reading Cookiebot throws', () => {
    const adapter = createCookiebotConsentAdapter({
      ...fakeHost().host,
      readCookiebot: () => {
        throw new Error('blocked');
      },
    });
    expect(adapter.read()).toEqual({ status: 'failed' });
  });

  it('opens Cookiebot’s banner again for Cookie settings, and does nothing before it has run', () => {
    const renew = vi.fn();
    const { host, state } = fakeHost();
    const adapter = createCookiebotConsentAdapter(host);
    expect(() => {
      adapter.open();
    }).not.toThrow();
    state.cookiebot = { ...answered(true, true), renew };
    adapter.open();
    expect(renew).toHaveBeenCalledOnce();
  });
});
