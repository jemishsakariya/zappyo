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

import { consentModeSignalsOf } from '../lib/consent-mode';
import { effectiveConsent, type ConsentSettings } from '../lib/consent-rules';
import type { ConsentToolReading } from '../lib/consent-signals';
import {
  createStubConsentAdapter,
  readStubConsentCookie,
  stubConsentReading,
  type StubConsentAdapter,
  type StubConsentChoice,
} from '../lib/stub-consent';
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

/** The stub's stored choice, `none` before an answer, `failed` when the cookies cannot be read. */
type StubSnapshot = StubConsentChoice | 'none' | 'failed';

function readStubSnapshot(): StubSnapshot {
  try {
    return readStubConsentCookie(document.cookie) ?? 'none';
  } catch {
    return 'failed';
  }
}

/** The tool's reading for a snapshot; `null` on the server and before the page has run. */
function readingOf(snapshot: StubSnapshot | null): ConsentToolReading | null {
  if (snapshot === null) {
    return null;
  }
  if (snapshot === 'failed') {
    return FAILED_READING;
  }
  return stubConsentReading(snapshot === 'none' ? null : snapshot);
}

/** Without a tool there is nothing to read: consent follows the admin's rules alone. */
const FAILED_READING: ConsentToolReading = { status: 'failed' };

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/** The snapshot of the server, of the first render, and of a page without the stub. */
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
 * Reads the consent tool once the page runs, keeps the visitor's consent for every ad and analytics part,
 * draws the `STUB` banner while the visitor has not answered (or after "Cookie settings"), and passes each
 * answer on to Consent Mode. The real Google-certified tool becomes one more adapter (blocked).
 */
export function ConsentProvider({ settings, children }: ConsentProviderProps): JSX.Element {
  const [isBannerOpen, setBannerOpen] = useState(false);
  // Made in the browser only (it reads the page's cookies); the server and the first render have none.
  const [adapter] = useState(() =>
    settings.tool === 'STUB' && typeof window !== 'undefined'
      ? stubAdapterOf(() => {
          setBannerOpen(true);
        })
      : null,
  );
  // The server and hydration read `null` (unknown); then the browser's cookie, and each new answer.
  const subscribe = useCallback(
    (onChange: () => void) => (adapter === null ? NO_SUBSCRIPTION() : adapter.subscribe(onChange)),
    [adapter],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    adapter === null ? readNothing : readStubSnapshot,
    readNothing,
  );
  const reading = useMemo(
    () => (settings.tool === 'STUB' ? readingOf(snapshot) : FAILED_READING),
    [settings.tool, snapshot],
  );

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
  const showBanner = adapter !== null && (isBannerOpen || reading?.status === 'pending');
  return (
    <ConsentContext.Provider value={value}>
      {children}
      {showBanner ? (
        <StubConsentBanner
          onChoose={(choice) => {
            adapter.choose(choice);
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
