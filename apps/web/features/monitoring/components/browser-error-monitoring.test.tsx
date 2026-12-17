import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  activeMonitor,
  DISABLED_MONITOR,
  setActiveMonitor,
  type ErrorMonitor,
} from '@zappyo/monitoring';

import {
  ConsentProvider,
  CookieSettingsButton,
  STUB_CONSENT_COOKIE,
  type ConsentSettings,
} from '@/features/consent';

import { BrowserErrorMonitoring } from './browser-error-monitoring';

const closeStarted = vi.fn(() => Promise.resolve(true));
const started: ErrorMonitor = { ...DISABLED_MONITOR, isEnabled: true, close: closeStarted };
const startBrowserMonitoring = vi.fn(() => started);

vi.mock('@zappyo/monitoring/browser', () => ({ startBrowserMonitoring }));

const DSN = 'https://public@o1.ingest.sentry.io/9';
const STUB: ConsentSettings = {
  requireConsent: true,
  tool: 'STUB',
  toolId: null,
  withoutConsent: 'NO_PROVIDER_ADS',
};

beforeEach(() => {
  setActiveMonitor(DISABLED_MONITOR);
  startBrowserMonitoring.mockClear();
});

afterEach(() => {
  document.cookie = `${STUB_CONSENT_COOKIE}=; max-age=0; path=/`;
});

function renderWith(dsn: string | null, cookie: string | null) {
  if (cookie !== null) {
    document.cookie = `${STUB_CONSENT_COOKIE}=${cookie}; path=/`;
  }
  return render(
    <ConsentProvider settings={STUB}>
      <BrowserErrorMonitoring settings={{ dsn, environment: 'test', release: null }} />
      <CookieSettingsButton />
    </ConsentProvider>,
  );
}

/** Lets the dynamic import and its `then` run. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('BrowserErrorMonitoring', () => {
  it('starts nothing while the visitor has not answered the consent banner', async () => {
    renderWith(DSN, null);
    await settle();

    expect(startBrowserMonitoring).not.toHaveBeenCalled();
    expect(activeMonitor()).toBe(DISABLED_MONITOR);
  });

  it('starts nothing when the visitor refused analytics', async () => {
    renderWith(DSN, 'refused');
    await settle();

    expect(startBrowserMonitoring).not.toHaveBeenCalled();
  });

  it('starts nothing without a DSN, whatever the consent', async () => {
    renderWith(null, 'all');
    await settle();

    expect(startBrowserMonitoring).not.toHaveBeenCalled();
  });

  // One test: the component keeps the started tracker for the page's life, as the browser does.
  it('starts the browser tracker once consent allows analytics, and stops it when withdrawn', async () => {
    renderWith(DSN, 'all');
    await settle();

    expect(startBrowserMonitoring).toHaveBeenCalledTimes(1);
    expect(startBrowserMonitoring).toHaveBeenCalledWith({
      dsn: DSN,
      environment: 'test',
      release: null,
      service: 'web',
    });
    expect(activeMonitor()).toBe(started);

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuse' }));
    await settle();

    expect(activeMonitor()).toBe(DISABLED_MONITOR);
    expect(closeStarted).toHaveBeenCalledTimes(1);
  });
});
