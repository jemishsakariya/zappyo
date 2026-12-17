/**
 * The analytics event client (P7-FE-01; kyp/backend/analytics.md sections 2 to 4). One typed `track` call
 * records an event; the client checks it with the shared schema, keeps it in a short queue and sends the
 * queue in batches of at most 20, a moment after the first event or at once when 20 wait. When the page is
 * hidden or closed, what waits goes with `sendBeacon`.
 *
 * It never throws and never retries: a bad event is dropped alone, a batch the network loses is lost
 * (counting is an estimate, and the page must never wait for it). Plain code with every browser part
 * passed in, so it is tested alone; `analytics.ts` wires it to the page.
 */
import {
  ANALYTICS_BATCH_MAX_EVENTS,
  BrowserAnalyticsEventSchema,
  type AnalyticsEntry,
  type AnalyticsEventBatchBody,
  type AnalyticsEventProperties,
  type BrowserAnalyticsEvent,
  type BrowserEventName,
} from '@zappyo/validation';

/** The properties of one browser event, as its schema takes them. */
export type BrowserEventProperties<Name extends BrowserEventName> = AnalyticsEventProperties<Name>;

/** How a batch leaves the page. */
export interface AnalyticsTransport {
  /** Sends a batch while the page stays (a keep-alive request). May reject; nothing waits for it. */
  readonly send: (body: AnalyticsEventBatchBody) => Promise<void>;
  /** Hands a batch to the browser as the page goes away; `false` when the browser would not take it. */
  readonly beacon: (body: AnalyticsEventBatchBody) => boolean;
}

/** Time, made replaceable for tests. `schedule` returns a function that cancels the call. */
export interface AnalyticsClock {
  readonly now: () => Date;
  readonly schedule: (callback: () => void, milliseconds: number) => () => void;
}

/** Why an event or a batch was dropped, for the development log. */
export type AnalyticsDropReason = 'invalid-event' | 'send-failed' | 'client-error';

export interface AnalyticsClientOptions {
  readonly transport: AnalyticsTransport;
  /** The random per-tab id kept in memory; `null` under Do Not Track or Global Privacy Control. */
  readonly tabId: string | null;
  /** How the tab arrived (referrer host and campaign); `null` for a direct visit. */
  readonly entry: AnalyticsEntry | null;
  readonly clock?: AnalyticsClock;
  /** How long the first event of a batch waits for others. */
  readonly batchDelayMs?: number;
  /** Told about each dropped event or lost batch (the development log); never required. */
  readonly onDrop?: (reason: AnalyticsDropReason, detail: unknown) => void;
}

export interface AnalyticsClient {
  /** Records one event. Never throws: an event its schema refuses is dropped. */
  readonly track: <Name extends BrowserEventName>(
    name: Name,
    properties: BrowserEventProperties<Name>,
    occurredAt?: Date,
  ) => void;
  /** Sends every waiting event now; `leaving` hands them to the browser's beacon (the page is going). */
  readonly flush: (options?: { readonly leaving?: boolean }) => void;
  /** How many events wait to be sent. */
  readonly pendingCount: () => number;
}

/** A short wait, so the events of one moment (a page view and a player load) share a request. */
export const ANALYTICS_BATCH_DELAY_MS = 1_000;

/** The real clock: `new Date()` and `setTimeout`. */
export const SYSTEM_ANALYTICS_CLOCK: AnalyticsClock = {
  now: () => new Date(),
  schedule: (callback, milliseconds) => {
    const handle = setTimeout(callback, milliseconds);
    return () => {
      clearTimeout(handle);
    };
  },
};

/** The request body for some events, with the tab id and the entry only when there are any. */
export function batchBodyOf(
  events: readonly BrowserAnalyticsEvent[],
  tabId: string | null,
  entry: AnalyticsEntry | null,
): AnalyticsEventBatchBody {
  return {
    ...(tabId === null ? {} : { tabId }),
    ...(entry === null ? {} : { entry }),
    events: [...events],
  };
}

/** Makes one client for the page. */
export function createAnalyticsClient(options: AnalyticsClientOptions): AnalyticsClient {
  const {
    transport,
    tabId,
    entry,
    clock = SYSTEM_ANALYTICS_CLOCK,
    batchDelayMs = ANALYTICS_BATCH_DELAY_MS,
  } = options;
  const queue: BrowserAnalyticsEvent[] = [];
  let cancelTimer: (() => void) | null = null;

  function report(reason: AnalyticsDropReason, detail: unknown): void {
    try {
      options.onDrop?.(reason, detail);
    } catch {
      // The development log must never break the page it reports on.
    }
  }

  function sendBatch(body: AnalyticsEventBatchBody, leaving: boolean): void {
    if (leaving && transport.beacon(body)) {
      return;
    }
    transport.send(body).catch((error: unknown) => {
      // Never retried (analytics.md section 3): a lost batch is lost, and the page does not wait.
      report('send-failed', error);
    });
  }

  function flush(flushOptions: { readonly leaving?: boolean } = {}): void {
    cancelTimer?.();
    cancelTimer = null;
    try {
      while (queue.length > 0) {
        const events = queue.splice(0, ANALYTICS_BATCH_MAX_EVENTS);
        sendBatch(batchBodyOf(events, tabId, entry), flushOptions.leaving === true);
      }
    } catch (error) {
      queue.length = 0;
      report('client-error', error);
    }
  }

  function track<Name extends BrowserEventName>(
    name: Name,
    properties: BrowserEventProperties<Name>,
    occurredAt: Date = clock.now(),
  ): void {
    try {
      const checked = BrowserAnalyticsEventSchema.safeParse({
        name,
        occurredAt: occurredAt.toISOString(),
        properties,
      });
      if (!checked.success) {
        report('invalid-event', { name, issues: checked.error.issues });
        return;
      }
      queue.push(checked.data);
      if (queue.length >= ANALYTICS_BATCH_MAX_EVENTS) {
        flush();
      } else {
        cancelTimer ??= clock.schedule(() => {
          cancelTimer = null;
          flush();
        }, batchDelayMs);
      }
    } catch (error) {
      report('client-error', error);
    }
  }

  return { track, flush, pendingCount: () => queue.length };
}
