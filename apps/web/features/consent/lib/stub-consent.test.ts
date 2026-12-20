import { describe, expect, it } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import { consentStateFromReading } from './consent-signals';
import {
  createStubConsentAdapter,
  readStubConsentCookie,
  STUB_CONSENT_COOKIE,
  stubConsentCookieOf,
  type StubConsentStore,
} from './stub-consent';

/** A cookie jar of one cookie, as `document.cookie` behaves for this name. */
function memoryStore(initial = ''): StubConsentStore & { cookies: () => string; opened: number } {
  let jar = initial;
  const store = {
    opened: 0,
    isSecure: true,
    readCookies: () => jar,
    writeCookie: (cookie: string) => {
      jar = cookie.split(';')[0] ?? '';
    },
    showBanner: () => {
      store.opened += 1;
    },
    cookies: () => jar,
  };
  return store;
}

describe('the stub consent tool', () => {
  it('is pending until the visitor chooses', () => {
    const stub = createStubConsentAdapter(memoryStore());
    expect(stub.tool).toBe('STUB');
    expect(stub.read()).toEqual({ status: 'pending' });
  });

  it('keeps each choice in a first-party cookie and maps it to the consent state', () => {
    const store = memoryStore();
    const stub = createStubConsentAdapter(store);
    stub.choose('all');
    expect(store.cookies()).toBe(`${STUB_CONSENT_COOKIE}=all`);
    expect(consentStateFromReading(stub.read())).toEqual(FULL_CONSENT);
    stub.choose('non_personalised');
    expect(consentStateFromReading(stub.read())).toEqual({
      adsAllowed: true,
      personalisedAdsAllowed: false,
      analyticsAllowed: false,
    });
    stub.choose('refused');
    expect(consentStateFromReading(stub.read())).toEqual(NO_CONSENT);
  });

  it('tells subscribers about a new choice until they stop listening', () => {
    const stub = createStubConsentAdapter(memoryStore());
    const statuses: string[] = [];
    const stop = stub.subscribe((reading) => statuses.push(reading.status));
    stub.choose('refused');
    stop();
    stub.choose('all');
    expect(statuses).toEqual(['answered']);
  });

  it('gives the same reading object until the choice changes', () => {
    const stub = createStubConsentAdapter(memoryStore());
    const pending = stub.read();
    expect(stub.read()).toBe(pending);
    stub.choose('all');
    const accepted = stub.read();
    expect(accepted).not.toBe(pending);
    expect(stub.read()).toBe(accepted);
  });

  it('reopens its banner for Cookie settings', () => {
    const store = memoryStore();
    createStubConsentAdapter(store).open();
    expect(store.opened).toBe(1);
  });

  it('reads as a failed tool when the cookies cannot be read', () => {
    const stub = createStubConsentAdapter({
      ...memoryStore(),
      readCookies: () => {
        throw new Error('cookies blocked');
      },
    });
    expect(stub.read()).toEqual({ status: 'failed' });
    expect(consentStateFromReading(stub.read())).toEqual(NO_CONSENT);
  });

  it('reads its cookie among others and ignores an unknown value', () => {
    expect(readStubConsentCookie(`theme=dark; ${STUB_CONSENT_COOKIE}=refused; x=1`)).toBe(
      'refused',
    );
    expect(readStubConsentCookie(`${STUB_CONSENT_COOKIE}=maybe`)).toBeNull();
    expect(readStubConsentCookie('theme=dark')).toBeNull();
  });

  it('writes a site-wide, Lax cookie, Secure on https', () => {
    expect(stubConsentCookieOf('all', true)).toBe(
      `${STUB_CONSENT_COOKIE}=all; Path=/; Max-Age=15552000; SameSite=Lax; Secure`,
    );
    expect(stubConsentCookieOf('refused', false)).toBe(
      `${STUB_CONSENT_COOKIE}=refused; Path=/; Max-Age=15552000; SameSite=Lax`,
    );
  });
});
