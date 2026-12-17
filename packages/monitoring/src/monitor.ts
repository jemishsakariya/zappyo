/**
 * The one interface the apps report through (`ErrorMonitor`), so code never calls Sentry itself. Without a
 * DSN every app gets `DISABLED_MONITOR`, which sends nothing and opens no connection.
 */
import type { Client, Scope, SeverityLevel } from '@sentry/core';

/** Short facts that help find the cause: the request id, the job id, the queue, the route. */
export type ReportTags = Readonly<Record<string, string | number | boolean>>;

/** What a report may carry besides the error. Everything here passes the scrubber too. */
export interface ReportContext {
  /** Indexed by Sentry, so issues can be searched and alert rules can match them. */
  readonly tags?: ReportTags;
  /** More detail, shown on the event only. */
  readonly extra?: Readonly<Record<string, unknown>>;
}

/** A named event: an alert (`operations.disk-space-low`) or a counted report (`csp-violation`). */
export interface NamedEventContext extends ReportContext {
  /** `warning` unless given. */
  readonly level?: Extract<SeverityLevel, 'info' | 'warning' | 'error' | 'fatal'>;
  /**
   * Added to the event name to group events: events with the same name and parts are one issue in Sentry,
   * so its count goes up instead of a new issue opening.
   */
  readonly groupBy?: readonly string[];
}

/** Reports errors and named events to the error tracker. */
export interface ErrorMonitor {
  /** False for the disabled monitor: nothing is ever sent. */
  readonly isEnabled: boolean;
  /** Reports an error with its stack. Never throws. */
  captureError(error: unknown, context?: ReportContext): void;
  /** Reports a named event, grouped by its name (and `groupBy`). Never throws. */
  captureEvent(name: string, context?: NamedEventContext): void;
  /** Waits until the reports made so far are sent, or the time is up. True when all were sent. */
  flush(timeoutMs: number): Promise<boolean>;
  /** Sends what is left and stops. */
  close(timeoutMs: number): Promise<boolean>;
}

/** The monitor of an app without a DSN: does nothing, so local runs and tests send nothing. */
export const DISABLED_MONITOR: ErrorMonitor = {
  isEnabled: false,
  captureError: () => undefined,
  captureEvent: () => undefined,
  flush: () => Promise.resolve(true),
  close: () => Promise.resolve(true),
};

/** A scope for one report: the shared scope's tags plus the report's own. */
function reportScope(scope: Scope, context: ReportContext | undefined): Scope {
  const eventScope = scope.clone();
  if (context?.tags !== undefined) {
    eventScope.setTags({ ...context.tags });
  }
  if (context?.extra !== undefined) {
    eventScope.setExtras({ ...context.extra });
  }
  return eventScope;
}

/**
 * The monitor over one Sentry client and its scope, whose every event is tagged with the app's `service`.
 * Each report gets a copy of the scope, so the tags of one request or job never leak into another's report.
 */
export function monitorOverScope(scope: Scope, client: Client, service: string): ErrorMonitor {
  scope.setTag('service', service);
  return {
    isEnabled: true,
    captureError(error, context) {
      reportScope(scope, context).captureException(error);
    },
    captureEvent(name, context) {
      const eventScope = reportScope(scope, context);
      eventScope.setFingerprint([name, ...(context?.groupBy ?? [])]);
      eventScope.setTag('event', name);
      eventScope.captureMessage(name, context?.level ?? 'warning');
    },
    flush: (timeoutMs) => Promise.resolve(client.flush(timeoutMs)),
    close: (timeoutMs) => Promise.resolve(client.close(timeoutMs)),
  };
}

declare global {
  /** The monitor `captureError` reports to; set once per process or page by `setActiveMonitor`. */
  // A global property can only be declared with `var`.
  var zappyoErrorMonitor: ErrorMonitor | undefined;
}

/**
 * Makes this monitor the one `captureError` uses. For the Next.js apps, whose server start
 * (`instrumentation.ts`), pages and browser code are separate bundles that share only the global object.
 */
export function setActiveMonitor(monitor: ErrorMonitor): void {
  globalThis.zappyoErrorMonitor = monitor;
}

/** The monitor set by `setActiveMonitor`, or the disabled one. */
export function activeMonitor(): ErrorMonitor {
  return globalThis.zappyoErrorMonitor ?? DISABLED_MONITOR;
}

/** Reports an error to the active monitor; does nothing while none is set. */
export function captureError(error: unknown, context?: ReportContext): void {
  activeMonitor().captureError(error, context);
}
