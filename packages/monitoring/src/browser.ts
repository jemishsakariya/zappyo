/**
 * Error tracking in a browser: the admin panel, and the website once the visitor's consent allows it
 * (FE-0032). Only uncaught errors, unhandled promise rejections and what our code reports: no tracing, no
 * replay, no sessions, no breadcrumbs. Loaded with a dynamic `import()`, so pages that never start it never
 * download it.
 */
import type { BaseTransportOptions, Transport } from '@sentry/core';
import {
  dedupeIntegration,
  getClient,
  getCurrentScope,
  globalHandlersIntegration,
  httpContextIntegration,
  init,
  linkedErrorsIntegration,
} from '@sentry/browser';

import { DISABLED_MONITOR, monitorOverScope, type ErrorMonitor } from './monitor.js';
import { sharedClientOptions, type MonitoringSettings } from './sentry-options.js';

export interface BrowserMonitorOptions extends MonitoringSettings {
  /** Tests only: where reports go instead of Sentry (`createRecordingTransport`). */
  readonly transport?: (options: BaseTransportOptions) => Transport;
}

/** Starts Sentry for this page and returns its monitor. A second call returns a monitor on the same client. */
export function startBrowserMonitoring(options: BrowserMonitorOptions): ErrorMonitor {
  if (options.dsn === null) {
    return DISABLED_MONITOR;
  }
  const existing = getClient();
  if (existing !== undefined) {
    return monitorOverScope(getCurrentScope(), existing, options.service);
  }
  const client = init({
    ...sharedClientOptions({ ...options, dsn: options.dsn }),
    defaultIntegrations: false,
    integrations: [
      globalHandlersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      // The page's address (its query string is scrubbed away) and the browser.
      httpContextIntegration(),
    ],
    ...(options.transport === undefined ? {} : { transport: options.transport }),
  });
  if (client === undefined) {
    return DISABLED_MONITOR;
  }
  return monitorOverScope(getCurrentScope(), client, options.service);
}
