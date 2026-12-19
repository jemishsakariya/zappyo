/*
 * The `COOKIEBOT` consent tool (P8-FE-13, decision FE-0036). Cookiebot's script (`uc.js`) keeps the
 * visitor's answer in `window.Cookiebot` and announces each change with window events; this adapter reads
 * that object after every event and turns it into the Consent Mode signals the rest of the site uses:
 * Cookiebot's `statistics` category allows analytics, its `marketing` category allows ads and personalised
 * ads (the same mapping Cookiebot's own Consent Mode uses). Its `preferences` category has no Zappyo part.
 * Nothing here loads Cookiebot: the root layout adds its script (`CookiebotScript`) only while it is the
 * chosen tool. The object, its events and `renew()` are those of www.cookiebot.com/en/developer/.
 */
import { z } from 'zod';

import { CookiebotDomainGroupIdSchema } from '@zappyo/validation';

import type { ConsentToolAdapter } from './consent-adapter';
import { CONSENT_MODE_DENIED } from './consent-mode';
import { keepSameReading, type ConsentSignals, type ConsentToolReading } from './consent-signals';

/** Cookiebot's script, from its default (`.com`) host. */
export const COOKIEBOT_SCRIPT_URL = 'https://consent.cookiebot.com/uc.js';

/** The id Cookiebot's documentation gives its script tag. */
export const COOKIEBOT_SCRIPT_ID = 'Cookiebot';

/**
 * The window events after which Cookiebot's answer may have changed: the answer is known (a stored one or
 * a new one), the page has loaded with it, the visitor accepted some categories, or declined them all.
 */
export const COOKIEBOT_EVENTS = [
  'CookiebotOnConsentReady',
  'CookiebotOnLoad',
  'CookiebotOnAccept',
  'CookiebotOnDecline',
] as const;

/** The Domain Group ID when it is a real one, else `null`: a strange value loads nothing. */
export function cookiebotDomainGroupIdOf(toolId: string | null): string | null {
  if (toolId === null) {
    return null;
  }
  const checked = CookiebotDomainGroupIdSchema.safeParse(toolId);
  return checked.success ? checked.data : null;
}

/** The part of `window.Cookiebot` the adapter reads. */
const CookiebotStateSchema = z.object({
  hasResponse: z.boolean(),
  consent: z.object({ statistics: z.boolean(), marketing: z.boolean() }),
});

/** Cookiebot's two categories that matter here. */
export type CookiebotCategories = { readonly statistics: boolean; readonly marketing: boolean };

/** The Consent Mode signals of Cookiebot's categories. */
export function cookiebotSignals(categories: CookiebotCategories): ConsentSignals {
  const marketing = categories.marketing ? 'granted' : 'denied';
  return {
    ...CONSENT_MODE_DENIED,
    ad_storage: marketing,
    ad_user_data: marketing,
    ad_personalization: marketing,
    analytics_storage: categories.statistics ? 'granted' : 'denied',
  };
}

/**
 * What `window.Cookiebot` says: `pending` before its script has run and while the visitor has not answered
 * (`hasResponse` false), `failed` when the object is not Cookiebot's, else the answer.
 */
export function cookiebotReading(cookiebot: unknown): ConsentToolReading {
  if (cookiebot === undefined || cookiebot === null) {
    return { status: 'pending' };
  }
  const state = CookiebotStateSchema.safeParse(cookiebot);
  if (!state.success) {
    return { status: 'failed' };
  }
  if (!state.data.hasResponse) {
    return { status: 'pending' };
  }
  return { status: 'answered', signals: cookiebotSignals(state.data.consent) };
}

/** Opens Cookiebot's banner again; does nothing before its script has run. */
function renewConsent(cookiebot: unknown): void {
  if (typeof cookiebot !== 'object' || cookiebot === null) {
    return;
  }
  const renew: unknown = Reflect.get(cookiebot, 'renew');
  if (typeof renew === 'function') {
    Reflect.apply(renew, cookiebot, []);
  }
}

/** Where the adapter finds Cookiebot; the page gives `window`. */
export type CookiebotHost = {
  /** `window.Cookiebot`, or `undefined` before its script has run. */
  readonly readCookiebot: () => unknown;
  readonly addEventListener: (type: string, listener: () => void) => void;
  readonly removeEventListener: (type: string, listener: () => void) => void;
};

/**
 * Creates the `COOKIEBOT` adapter over the page's window. `read` gives the same object while the answer
 * has not changed, so React can use it as a store snapshot. No method throws.
 */
export function createCookiebotConsentAdapter(host: CookiebotHost): ConsentToolAdapter {
  let last: ConsentToolReading = { status: 'pending' };

  function read(): ConsentToolReading {
    let next: ConsentToolReading;
    try {
      next = cookiebotReading(host.readCookiebot());
    } catch {
      next = { status: 'failed' };
    }
    last = keepSameReading(last, next);
    return last;
  }

  return {
    tool: 'COOKIEBOT',
    read,
    open: () => {
      try {
        renewConsent(host.readCookiebot());
      } catch {
        // Cookiebot's own failure to reopen leaves the visitor's answer as it was.
      }
    },
    subscribe: (listener) => {
      const handleChange = (): void => {
        listener(read());
      };
      for (const event of COOKIEBOT_EVENTS) {
        host.addEventListener(event, handleChange);
      }
      return () => {
        for (const event of COOKIEBOT_EVENTS) {
          host.removeEventListener(event, handleChange);
        }
      };
    },
  };
}
