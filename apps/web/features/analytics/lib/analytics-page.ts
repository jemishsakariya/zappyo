/**
 * The page's one analytics client (P7-FE-01), shared by every part that records an event: the page views,
 * the player, the favorite heart, the search page and the ad slots. `trackEvent` can be called before the
 * root layout has started analytics (child components run their effects first): those events wait, at most
 * `EARLY_EVENTS_MAX`, and are sent or dropped once `startAnalytics` knows whether this page counts. A page
 * that is being prerendered starts only when it is shown.
 */
import type { AnalyticsEntry, BrowserEventName } from '@zappyo/validation';

import {
  createAnalyticsClient,
  type AnalyticsClient,
  type AnalyticsClock,
  type AnalyticsDropReason,
  type AnalyticsTransport,
  type BrowserEventProperties,
} from './analytics-client';
import { arrivalEntryOf, type ArrivalFacts } from './arrival-entry';
import { shouldSendAnalytics, type AnalyticsSwitches } from './analytics-gate';
import { tabIdFor, type PrivacySignals } from './tab-identity';

/** What the page tells analytics about the browser, read once when analytics starts. */
export interface AnalyticsEnvironment {
  readonly isAutomated: boolean;
  readonly privacy: PrivacySignals;
  readonly arrival: ArrivalFacts;
  /** Calls `callback` each time the page is hidden or left, so what waits is sent. */
  readonly onLeave: (callback: () => void) => void;
  /** Calls `callback` once the page is shown: at once, or when a prerendered page is opened. */
  readonly whenShown: (callback: () => void) => void;
}

export interface AnalyticsPageOptions {
  readonly transport: AnalyticsTransport;
  readonly readEnvironment: () => AnalyticsEnvironment;
  readonly clock?: AnalyticsClock;
  /** Makes the tab id; random by default. */
  readonly makeTabId?: () => string;
}

/** The settings `startAnalytics` takes, plus the development log. */
export interface AnalyticsStart extends AnalyticsSwitches {
  readonly onDrop?: (reason: AnalyticsDropReason, detail: unknown) => void;
}

export interface AnalyticsPage {
  readonly trackEvent: <Name extends BrowserEventName>(
    name: Name,
    properties: BrowserEventProperties<Name>,
  ) => void;
  /** Decides once whether this page sends events, then sends or drops what waited. Later calls do nothing. */
  readonly startAnalytics: (start: AnalyticsStart) => void;
  /** Sends what waits at once, as the page goes away. */
  readonly flushAnalytics: () => void;
  /** The tab id and entry the batches carry; `null` before analytics runs (for tests). */
  readonly identity: () => { tabId: string | null; entry: AnalyticsEntry | null } | null;
}

/** The most events kept while analytics has not started yet. */
export const EARLY_EVENTS_MAX = 50;

type EarlyEvent = {
  readonly record: (client: AnalyticsClient) => void;
};

type PageState =
  | { readonly status: 'waiting'; readonly early: EarlyEvent[] }
  | { readonly status: 'off' }
  | {
      readonly status: 'on';
      readonly client: AnalyticsClient;
      readonly tabId: string | null;
      readonly entry: AnalyticsEntry | null;
    };

/** Makes the analytics of one page. `analytics.ts` makes the real one; tests make their own. */
export function createAnalyticsPage(options: AnalyticsPageOptions): AnalyticsPage {
  let state: PageState = { status: 'waiting', early: [] };
  let isStarted = false;
  const now = (): Date => options.clock?.now() ?? new Date();

  function turnOn(environment: AnalyticsEnvironment, start: AnalyticsStart): void {
    const early = state.status === 'waiting' ? state.early : [];
    const tabId = tabIdFor(environment.privacy, options.makeTabId);
    const entry = arrivalEntryOf(environment.arrival);
    const client = createAnalyticsClient({
      transport: options.transport,
      tabId,
      entry,
      ...(options.clock === undefined ? {} : { clock: options.clock }),
      ...(start.onDrop === undefined ? {} : { onDrop: start.onDrop }),
    });
    state = { status: 'on', client, tabId, entry };
    for (const event of early) {
      event.record(client);
    }
    environment.onLeave(() => {
      client.flush({ leaving: true });
    });
  }

  return {
    trackEvent: (name, properties) => {
      if (state.status === 'on') {
        state.client.track(name, properties);
      } else if (state.status === 'waiting' && state.early.length < EARLY_EVENTS_MAX) {
        const occurredAt = now();
        state.early.push({
          record: (client) => {
            client.track(name, properties, occurredAt);
          },
        });
      }
    },
    startAnalytics: (start) => {
      if (isStarted) {
        return;
      }
      isStarted = true;
      try {
        const environment = options.readEnvironment();
        if (!shouldSendAnalytics(start, environment.isAutomated)) {
          state = { status: 'off' };
          return;
        }
        environment.whenShown(() => {
          turnOn(environment, start);
        });
      } catch (error) {
        state = { status: 'off' };
        start.onDrop?.('client-error', error);
      }
    },
    flushAnalytics: () => {
      if (state.status === 'on') {
        state.client.flush({ leaving: true });
      }
    },
    identity: () => (state.status === 'on' ? { tabId: state.tabId, entry: state.entry } : null),
  };
}
