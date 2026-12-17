'use client';

import { useEffect } from 'react';

import { setActiveMonitor, type MonitoringConfig } from '@zappyo/monitoring';

type ErrorMonitoringProps = {
  /** The panel's `SENTRY_*` settings, read by the root layout. The DSN's key is public by design. */
  settings: MonitoringConfig;
};

let isStarted = false;

/**
 * Starts the browser error tracker for the panel's staff when a DSN is set (P8-PL-08): errors only,
 * scrubbed by `@zappyo/monitoring`, no replay, no tracing. The SDK is its own chunk, loaded only then. It
 * draws nothing.
 */
export function ErrorMonitoring({ settings }: ErrorMonitoringProps): null {
  useEffect(() => {
    if (settings.dsn === null || isStarted) {
      return;
    }
    isStarted = true;
    void import('@zappyo/monitoring/browser').then(({ startBrowserMonitoring }) => {
      setActiveMonitor(startBrowserMonitoring({ ...settings, service: 'admin' }));
    });
  }, [settings]);

  return null;
}
