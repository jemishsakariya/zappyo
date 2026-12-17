/**
 * Error tracking for a Node.js server: the API, the worker, and the servers of the website and the admin
 * panel (BE-0040). Its own Sentry client and scope, not Sentry's global one, so nothing is patched or
 * instrumented: reports are made only where our code calls the monitor (the API's error handler, the
 * worker's failed jobs, Next.js's `onRequestError`). Without a DSN it returns the disabled monitor and
 * Sentry is never started.
 */
import type { BaseTransportOptions, Transport } from '@sentry/core';
import {
  defaultStackParser,
  linkedErrorsIntegration,
  makeNodeTransport,
  NodeClient,
  Scope,
} from '@sentry/node';

import { DISABLED_MONITOR, monitorOverScope, type ErrorMonitor } from './monitor.js';
import { sharedClientOptions, type MonitoringSettings } from './sentry-options.js';

export interface NodeMonitorOptions extends MonitoringSettings {
  /** Tests only: where reports go instead of Sentry (`createRecordingTransport`). */
  readonly transport?: (options: BaseTransportOptions) => Transport;
}

/** The monitor for one server process. */
export function createNodeMonitor(options: NodeMonitorOptions): ErrorMonitor {
  if (options.dsn === null) {
    return DISABLED_MONITOR;
  }
  const client = new NodeClient({
    ...sharedClientOptions({ ...options, dsn: options.dsn }),
    // A thrown error's `cause` chain is reported with it.
    integrations: [linkedErrorsIntegration()],
    stackParser: defaultStackParser,
    transport: options.transport ?? makeNodeTransport,
    // The container's host name says nothing useful; the `service` tag names the app.
    includeServerName: false,
    // Sentry's automatic instrumentation of Node.js modules stays off: errors only.
    enableRuntimeChannelInjection: false,
  });
  const scope = new Scope();
  scope.setClient(client);
  client.init();
  return monitorOverScope(scope, client, options.service);
}
