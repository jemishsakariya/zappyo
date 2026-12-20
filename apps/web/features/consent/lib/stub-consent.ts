/*
 * The `STUB` consent tool: Zappyo's own minimal test banner, for development and tests. It is NOT a
 * Google-certified consent tool and must never be the production choice. The visitor's choice is kept in
 * one first-party cookie, so the server and the browser read the same answer.
 */
import { z } from 'zod';

import type { ConsentToolAdapter } from './consent-adapter';
import { CONSENT_MODE_DENIED, consentModeSignalsOf } from './consent-mode';
import { keepSameReading, type ConsentSignals, type ConsentToolReading } from './consent-signals';

/** The stub banner's cookie. */
export const STUB_CONSENT_COOKIE = 'zappyo_consent_stub';
/** How long the choice is kept: 180 days. */
export const STUB_CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

/** The three buttons of the stub banner. */
export const STUB_CONSENT_CHOICES = ['all', 'non_personalised', 'refused'] as const;
export const StubConsentChoiceSchema = z.enum(STUB_CONSENT_CHOICES);
export type StubConsentChoice = z.infer<typeof StubConsentChoiceSchema>;

/** The Consent Mode signals of each choice. */
export function stubConsentSignals(choice: StubConsentChoice): ConsentSignals {
  if (choice === 'all') {
    return consentModeSignalsOf({
      adsAllowed: true,
      personalisedAdsAllowed: true,
      analyticsAllowed: true,
    });
  }
  if (choice === 'non_personalised') {
    return { ...CONSENT_MODE_DENIED, ad_storage: 'granted' };
  }
  return CONSENT_MODE_DENIED;
}

/** The choice in a `Cookie` header or `document.cookie`, or `null` when there is none or it is unknown. */
export function readStubConsentCookie(cookieHeader: string): StubConsentChoice | null {
  for (const part of cookieHeader.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === STUB_CONSENT_COOKIE) {
      const parsed = StubConsentChoiceSchema.safeParse(value.join('='));
      return parsed.success ? parsed.data : null;
    }
  }
  return null;
}

/** The `document.cookie` assignment that keeps a choice (first party, the whole site, `Lax`). */
export function stubConsentCookieOf(choice: StubConsentChoice, isSecure: boolean): string {
  const attributes = [
    `${STUB_CONSENT_COOKIE}=${choice}`,
    'Path=/',
    `Max-Age=${String(STUB_CONSENT_MAX_AGE_SECONDS)}`,
    'SameSite=Lax',
  ];
  if (isSecure) {
    attributes.push('Secure');
  }
  return attributes.join('; ');
}

/** The reading of a stored choice: none yet is `pending`. */
export function stubConsentReading(choice: StubConsentChoice | null): ConsentToolReading {
  return choice === null
    ? { status: 'pending' }
    : { status: 'answered', signals: stubConsentSignals(choice) };
}

/** Where the stub keeps its choice and shows its banner; the page gives the real ones. */
export type StubConsentStore = {
  readCookies: () => string;
  writeCookie: (cookie: string) => void;
  isSecure: boolean;
  /** Shows the stub banner (Cookie settings). */
  showBanner: () => void;
};

/** The stub tool: the adapter, plus `choose` for the stub banner's buttons. */
export type StubConsentAdapter = ConsentToolAdapter & {
  readonly choose: (choice: StubConsentChoice) => void;
};

/**
 * Creates the `STUB` adapter over a cookie store. A store that throws reads as a failed tool. `read` gives
 * the same object while the choice has not changed, so React can use it as a store snapshot.
 */
export function createStubConsentAdapter(store: StubConsentStore): StubConsentAdapter {
  const listeners = new Set<(reading: ConsentToolReading) => void>();
  let last: ConsentToolReading = { status: 'pending' };

  function read(): ConsentToolReading {
    let next: ConsentToolReading;
    try {
      next = stubConsentReading(readStubConsentCookie(store.readCookies()));
    } catch {
      next = { status: 'failed' };
    }
    last = keepSameReading(last, next);
    return last;
  }

  return {
    tool: 'STUB',
    read,
    open: () => {
      store.showBanner();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    choose: (choice) => {
      store.writeCookie(stubConsentCookieOf(choice, store.isSecure));
      const reading = read();
      for (const listener of [...listeners]) {
        listener(reading);
      }
    },
  };
}
