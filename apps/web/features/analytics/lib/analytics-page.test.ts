import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AnalyticsEventBatchBody } from '@zappyo/validation';

import type { AnalyticsClock } from './analytics-client';
import { createAnalyticsPage, EARLY_EVENTS_MAX, type AnalyticsEnvironment } from './analytics-page';

const GAME_ID = '0190f0f0-0000-7000-8000-0000000000aa';
const ON = { isCollecting: true, isMaintenance: false, countsAutomatedBrowsers: false };

const clock: AnalyticsClock = {
  now: () => new Date('2026-12-17T10:00:00.000Z'),
  // Timers never run: the tests flush by leaving the page.
  schedule: () => () => undefined,
};

type FakeBrowser = AnalyticsEnvironment & {
  /** The page is hidden or left. */
  leave: () => void;
  /** A prerendered page is opened. */
  show: () => void;
};

/** A browser; `isPrerendered` holds the start until `show` is called. */
function environment(
  overrides: Partial<Omit<AnalyticsEnvironment, 'onLeave' | 'whenShown'>> = {},
  isPrerendered = false,
): FakeBrowser {
  const leaveCallbacks: Array<() => void> = [];
  const showCallbacks: Array<() => void> = [];
  return {
    isAutomated: false,
    privacy: { doNotTrack: null, globalPrivacyControl: false },
    arrival: { referrer: '', search: '', ownHost: 'zappyo.test' },
    ...overrides,
    onLeave: (callback) => {
      leaveCallbacks.push(callback);
    },
    whenShown: (callback) => {
      if (isPrerendered) {
        showCallbacks.push(callback);
      } else {
        callback();
      }
    },
    leave: () => {
      for (const callback of leaveCallbacks) {
        callback();
      }
    },
    show: () => {
      for (const callback of showCallbacks) {
        callback();
      }
    },
  };
}

function setUp(browser = environment()): {
  page: ReturnType<typeof createAnalyticsPage>;
  sent: AnalyticsEventBatchBody[];
  beaconed: AnalyticsEventBatchBody[];
  browser: FakeBrowser;
} {
  const sent: AnalyticsEventBatchBody[] = [];
  const beaconed: AnalyticsEventBatchBody[] = [];
  const page = createAnalyticsPage({
    transport: {
      send: (body) => {
        sent.push(body);
        return Promise.resolve();
      },
      beacon: (body) => {
        beaconed.push(body);
        return true;
      },
    },
    readEnvironment: () => browser,
    clock,
    makeTabId: () => 'AbCdEfGhIjKlMnOpQrStUv',
  });
  return { page, sent, beaconed, browser };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createAnalyticsPage', () => {
  it('keeps the events sent before it starts, then sends them once this page counts', () => {
    const { page, beaconed, browser } = setUp();
    page.trackEvent('game_player_load', { gameId: GAME_ID });
    page.startAnalytics(ON);
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    browser.leave();

    expect(beaconed).toHaveLength(1);
    expect(beaconed[0]?.tabId).toBe('AbCdEfGhIjKlMnOpQrStUv');
    expect(beaconed[0]?.events).toMatchObject([
      { name: 'game_player_load' },
      { name: 'game_play_click' },
    ]);
  });

  it('keeps at most 50 early events', () => {
    const { page, sent, beaconed, browser } = setUp();
    for (let index = 0; index < EARLY_EVENTS_MAX + 5; index += 1) {
      page.trackEvent('game_play_click', { gameId: GAME_ID });
    }
    page.startAnalytics(ON);
    browser.leave();
    const events = [...sent, ...beaconed].flatMap((body) => body.events);
    expect(events).toHaveLength(EARLY_EVENTS_MAX);
  });

  it.each([
    ['collecting is off', { ...ON, isCollecting: false }, false],
    ['the site is in maintenance', { ...ON, isMaintenance: true }, false],
    ['the browser is automated', ON, true],
  ])('sends nothing when %s', (_reason, start, isAutomated) => {
    const { page, sent, beaconed, browser } = setUp(environment({ isAutomated }));
    page.trackEvent('game_player_load', { gameId: GAME_ID });
    page.startAnalytics(start);
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    page.flushAnalytics();
    browser.leave();
    expect([...sent, ...beaconed]).toEqual([]);
    expect(page.identity()).toBeNull();
  });

  it('counts an automated browser only when the website configuration says so', () => {
    const { page, beaconed } = setUp(environment({ isAutomated: true }));
    page.startAnalytics({ ...ON, countsAutomatedBrowsers: true });
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    page.flushAnalytics();
    expect(beaconed).toHaveLength(1);
  });

  it('decides once: a second start changes nothing', () => {
    const { page, beaconed } = setUp();
    page.startAnalytics({ ...ON, isCollecting: false });
    page.startAnalytics(ON);
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    page.flushAnalytics();
    expect(beaconed).toEqual([]);
  });

  it('sends events without a tab id under Do Not Track or Global Privacy Control', () => {
    const { page, beaconed } = setUp(
      environment({ privacy: { doNotTrack: '1', globalPrivacyControl: false } }),
    );
    page.startAnalytics(ON);
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    page.flushAnalytics();
    expect(beaconed).toHaveLength(1);
    expect(beaconed[0]).not.toHaveProperty('tabId');

    const gpc = setUp(environment({ privacy: { doNotTrack: null, globalPrivacyControl: true } }));
    gpc.page.startAnalytics(ON);
    expect(gpc.page.identity()).toEqual({ tabId: null, entry: null });
  });

  it('carries how the tab arrived on every batch', () => {
    const { page, beaconed } = setUp(
      environment({
        arrival: {
          referrer: 'https://www.Example.com/some/page?q=secret',
          search: '?utm_source=newsletter&utm_medium=email&other=x',
          ownHost: 'zappyo.test',
        },
      }),
    );
    page.startAnalytics(ON);
    page.trackEvent('game_play_click', { gameId: GAME_ID });
    page.flushAnalytics();
    expect(beaconed[0]?.entry).toEqual({
      referrerHost: 'www.example.com',
      campaignSource: 'newsletter',
      campaignMedium: 'email',
    });
  });

  it('starts a prerendered page only when it is shown', () => {
    const browser = environment({}, true);
    const { page, beaconed } = setUp(browser);
    page.trackEvent('game_player_load', { gameId: GAME_ID });
    page.startAnalytics(ON);
    page.flushAnalytics();
    expect(beaconed).toEqual([]);
    browser.show();
    page.flushAnalytics();
    expect(beaconed).toHaveLength(1);
  });

  it('never writes the tab id or anything else to cookies, local storage or session storage', () => {
    const storedBefore = [
      { ...window.localStorage },
      { ...window.sessionStorage },
      document.cookie,
    ];
    const cookieSetter = vi.spyOn(document, 'cookie', 'set');
    const localWrite = vi.spyOn(window.localStorage, 'setItem');
    const sessionWrite = vi.spyOn(window.sessionStorage, 'setItem');
    const storageWrite = vi.spyOn(Storage.prototype, 'setItem');

    const { page, beaconed, browser } = setUp();
    page.startAnalytics(ON);
    page.trackEvent('game_player_load', { gameId: GAME_ID });
    browser.leave();

    expect(beaconed).toHaveLength(1);
    expect(cookieSetter).not.toHaveBeenCalled();
    expect(localWrite).not.toHaveBeenCalled();
    expect(sessionWrite).not.toHaveBeenCalled();
    expect(storageWrite).not.toHaveBeenCalled();
    expect([{ ...window.localStorage }, { ...window.sessionStorage }, document.cookie]).toEqual(
      storedBefore,
    );
  });

  it('turns analytics off, without throwing, when reading the browser fails', () => {
    const onDrop = vi.fn();
    const page = createAnalyticsPage({
      transport: { send: () => Promise.resolve(), beacon: () => true },
      readEnvironment: () => {
        throw new Error('no navigator');
      },
    });
    expect(() => {
      page.startAnalytics({ ...ON, onDrop });
      page.trackEvent('game_play_click', { gameId: GAME_ID });
    }).not.toThrow();
    expect(onDrop).toHaveBeenCalledWith('client-error', expect.any(Error));
  });
});
