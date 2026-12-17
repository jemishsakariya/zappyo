'use client';

import { useEffect } from 'react';

import {
  DISABLED_MONITOR,
  setActiveMonitor,
  type ErrorMonitor,
  type MonitoringConfig,
} from '@zappyo/monitoring';

import { useConsent } from '@/features/consent';

import { isBrowserMonitoringAllowed } from '../lib/monitoring-gate';

type BrowserErrorMonitoringProps = {
  /** The website's `SENTRY_*` settings, read by the root layout. The DSN's key is public by design. */
  settings: MonitoringConfig;
};

/** How long a withdrawn consent waits for reports already made to be sent. */
const CLOSE_TIMEOUT_MS = 2_000;

/** The browser's monitor, once started: one per page load. */
let started: ErrorMonitor | null = null;

/**
 * Starts the browser error tracker once the visitor's consent allows analytics and a DSN is set (P8-FE-08,
 * FE-0032), and stops it again if the consent is withdrawn. The SDK is loaded only then, as its own chunk,
 * so a visitor without consent never downloads it. It draws nothing.
 */
export function BrowserErrorMonitoring({ settings }: BrowserErrorMonitoringProps): null {
  const { consent, status } = useConsent();
  const isAllowed = isBrowserMonitoringAllowed(settings, consent, status === 'settled');

  useEffect(() => {
    if (!isAllowed) {
      if (started !== null) {
        const stopping = started;
        started = null;
        setActiveMonitor(DISABLED_MONITOR);
        void stopping.close(CLOSE_TIMEOUT_MS);
      }
      return;
    }
    if (started !== null) {
      return;
    }
    let isCancelled = false;
    void import('@zappyo/monitoring/browser').then(({ startBrowserMonitoring }) => {
      if (isCancelled || started !== null) {
        return;
      }
      started = startBrowserMonitoring({ ...settings, service: 'web' });
      setActiveMonitor(started);
    });
    return () => {
      isCancelled = true;
    };
  }, [isAllowed, settings]);

  return null;
}
