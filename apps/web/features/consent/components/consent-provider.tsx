'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';

import { NO_CONSENT, type ConsentState } from '@zappyo/ad-providers';
import type { ConsentTool } from '@zappyo/validation';

import type { ConsentToolAdapter } from '../lib/consent-adapter';
import { consentModeSignalsOf } from '../lib/consent-mode';
import { effectiveConsent, type ConsentSettings } from '../lib/consent-rules';
import type { ConsentToolReading } from '../lib/consent-signals';
import { createCookiebotConsentAdapter } from '../lib/cookiebot';
import { createStubConsentAdapter, type StubConsentAdapter } from '../lib/stub-consent';
import { StubConsentBanner } from './stub-consent-banner';

/**
 * Where the visitor's consent stands: `unknown` until the page has read the tool (always on the server),
 * `pending` while the visitor has not answered, `settled` once the consent is final for now (answered,
 * the tool failed, or consent is not required).
 */
export type ConsentStatus = 'unknown' | 'pending' | 'settled';

export type ConsentContextValue = {
  readonly consent: ConsentState;
  readonly status: ConsentStatus;
  readonly tool: ConsentTool;
  /** Opens the consent tool again ("Cookie settings"); does nothing without a tool. */
  readonly openSettings: () => void;
};

const SERVER_VALUE: ConsentContextValue = {
  consent: NO_CONSENT,
  status: 'unknown',
  tool: 'NONE',
  openSettings: () => undefined,
};

const ConsentContext = createContext<ConsentContextValue>(SERVER_VALUE);

/** The visitor's consent, from the nearest `ConsentProvider`. */
export function useConsent(): ConsentContextValue {
  return useContext(ConsentContext);
}

/** The stub tool over the page's own cookie; it shows its banner through `showBanner`. */
function stubAdapterOf(showBanner: () => void): StubConsentAdapter {
  return createStubConsentAdapter({
    readCookies: () => document.cookie,
    writeCookie: (cookie) => {
      // The stub's one first-party cookie (stub-consent.ts); there is no server part to set it.
      document.cookie = cookie;
    },
    isSecure: window.location.protocol === 'https:',
    showBanner,
  });
}

/** Cookiebot, read from `window.Cookiebot` after its window events (P8-FE-13). */
function cookiebotAdapterOf(): ConsentToolAdapter {
  return createCookiebotConsentAdapter({
    readCookiebot: (): unknown => Reflect.get(window, 'Cookiebot'),
    addEventListener: (type, listener) => {
      window.addEventListener(type, listener);
    },
    removeEventListener: (type, listener) => {
      window.removeEventListener(type, listener);
    },
  });
}

/** The tool running in this page, and the stub's own part (its banner's buttons) when it is the stub. */
type PageTool = {
  readonly adapter: ConsentToolAdapter;
  readonly stub: StubConsentAdapter | null;
};

/** The chosen tool in the browser; `null` on the server and without a tool. */
function pageToolOf(tool: ConsentTool, showStubBanner: () => void): PageTool | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (tool === 'STUB') {
    const stub = stubAdapterOf(showStubBanner);
    return { adapter: stub, stub };
  }
  if (tool === 'COOKIEBOT') {
    return { adapter: cookiebotAdapterOf(), stub: null };
  }
  return null;
}

/** Without a tool there is nothing to read: consent follows the admin's rules alone. */
const FAILED_READING: ConsentToolReading = { status: 'failed' };

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/** The snapshot of the server and of the first render. */
function readNothing(): null {
  return null;
}

/** Tells Google's tags (Consent Mode) what the visitor allows, when the page has `gtag`. */
function updateConsentMode(consent: ConsentState): void {
  const gtag: unknown = Reflect.get(window, 'gtag');
  if (typeof gtag === 'function') {
    Reflect.apply(gtag, window, ['consent', 'update', consentModeSignalsOf(consent)]);
  }
}

type ConsentProviderProps = {
  /** The admin's consent settings (`consent` of the public ad configuration). */
  readonly settings: ConsentSettings;
  readonly children: ReactNode;
};

/**
 * Reads the consent tool once the page runs (the `STUB` banner or Cookiebot), keeps the visitor's consent
 * for every ad and analytics part, draws the `STUB` banner while the visitor has not answered (or after
 * "Cookie settings"), and passes each answer on to Consent Mode. Cookiebot draws its own banner; its script
 * is added by the root layout (`CookiebotScript`).
 */
export function ConsentProvider({ settings, children }: ConsentProviderProps): JSX.Element {
  const [isBannerOpen, setBannerOpen] = useState(false);
  // Made in the browser only (it reads the page's cookies or `window`); the server has none.
  const [pageTool] = useState(() =>
    pageToolOf(settings.tool, () => {
      setBannerOpen(true);
    }),
  );
  const adapter = pageTool?.adapter ?? null;
  // The server and hydration read `null` (unknown); then the tool's answer, and each new one. Each
  // adapter gives the same reading object until the answer changes.
  const subscribe = useCallback(
    (onChange: () => void) => (adapter === null ? NO_SUBSCRIPTION() : adapter.subscribe(onChange)),
    [adapter],
  );
  const readSnapshot = useCallback(
    (): ConsentToolReading | null => (adapter === null ? null : adapter.read()),
    [adapter],
  );
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, readNothing);
  const reading = settings.tool === 'NONE' ? FAILED_READING : snapshot;
  const consent = useMemo(
    () => (reading === null ? NO_CONSENT : effectiveConsent(settings, reading)),
    [settings, reading],
  );
  const status = statusOf(settings, reading);

  useEffect(() => {
    if (status === 'settled') {
      updateConsentMode(consent);
    }
  }, [consent, status]);

  const value: ConsentContextValue = {
    consent,
    status,
    tool: settings.tool,
    openSettings: () => {
      adapter?.open();
    },
  };
  const stub = pageTool?.stub ?? null;
  const showBanner = stub !== null && (isBannerOpen || reading?.status === 'pending');

  return (
    <ConsentContext.Provider value={value}>
      {children}
      {showBanner ? (
        <StubConsentBanner
          onChoose={(choice) => {
            stub.choose(choice);
            setBannerOpen(false);
          }}
        />
      ) : null}
    </ConsentContext.Provider>
  );
}

/** Where the consent stands, from the settings and the tool's reading (`null` before the page has run). */
export function statusOf(
  settings: ConsentSettings,
  reading: ConsentToolReading | null,
): ConsentStatus {
  if (reading === null) {
    return 'unknown';
  }
  if (settings.requireConsent && reading.status === 'pending') {
    return 'pending';
  }
  return 'settled';
}
