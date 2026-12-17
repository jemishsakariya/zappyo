import { describe, expect, it, vi } from 'vitest';

import {
  ANALYTICS_BATCH_MAX_EVENTS,
  AnalyticsEventBatchBodySchema,
  type AnalyticsEventBatchBody,
} from '@zappyo/validation';

import {
  ANALYTICS_BATCH_DELAY_MS,
  createAnalyticsClient,
  type AnalyticsClock,
  type AnalyticsTransport,
} from './analytics-client';

const GAME_ID = '0190f0f0-0000-7000-8000-0000000000aa';
const TAB_ID = 'AbCdEfGhIjKlMnOpQrStUv';
const NOW = new Date('2026-12-17T10:00:00.000Z');

/** A clock whose timers run only when the test says so. */
function manualClock(): AnalyticsClock & { runTimers: () => void; waiting: () => number } {
  let timers: Array<() => void> = [];
  return {
    now: () => NOW,
    schedule: (callback) => {
      timers.push(callback);
      return () => {
        timers = timers.filter((timer) => timer !== callback);
      };
    },
    runTimers: () => {
      const due = timers;
      timers = [];
      for (const timer of due) {
        timer();
      }
    },
    waiting: () => timers.length,
  };
}

/** A transport that keeps every batch it is given. */
function recordingTransport(beaconAnswer = true): AnalyticsTransport & {
  sent: AnalyticsEventBatchBody[];
  beaconed: AnalyticsEventBatchBody[];
} {
  const sent: AnalyticsEventBatchBody[] = [];
  const beaconed: AnalyticsEventBatchBody[] = [];
  return {
    sent,
    beaconed,
    send: (body) => {
      sent.push(body);
      return Promise.resolve();
    },
    beacon: (body) => {
      beaconed.push(body);
      return beaconAnswer;
    },
  };
}

describe('createAnalyticsClient', () => {
  it('waits a moment, then sends the events of that moment together as one valid batch', () => {
    const clock = manualClock();
    const transport = recordingTransport();
    const client = createAnalyticsClient({ transport, tabId: TAB_ID, entry: null, clock });

    client.track('page_view', { path: '/games/car-racing', pageType: 'GAME', referrerHost: null });
    client.track('game_player_load', { gameId: GAME_ID });
    expect(transport.sent).toEqual([]);
    expect(client.pendingCount()).toBe(2);
    expect(clock.waiting()).toBe(1);

    clock.runTimers();
    expect(transport.sent).toHaveLength(1);
    const [body] = transport.sent;
    expect(AnalyticsEventBatchBodySchema.parse(body)).toEqual(body);
    expect(body).toEqual({
      tabId: TAB_ID,
      events: [
        {
          name: 'page_view',
          occurredAt: NOW.toISOString(),
          properties: { path: '/games/car-racing', pageType: 'GAME', referrerHost: null },
        },
        {
          name: 'game_player_load',
          occurredAt: NOW.toISOString(),
          properties: { gameId: GAME_ID },
        },
      ],
    });
    expect(client.pendingCount()).toBe(0);
  });

  it('sends at once when 20 events wait, and never more than 20 in a request', () => {
    const clock = manualClock();
    const transport = recordingTransport();
    const client = createAnalyticsClient({ transport, tabId: null, entry: null, clock });

    for (let index = 0; index < ANALYTICS_BATCH_MAX_EVENTS + 1; index += 1) {
      client.track('game_play_click', { gameId: GAME_ID });
    }
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]?.events).toHaveLength(ANALYTICS_BATCH_MAX_EVENTS);
    expect(client.pendingCount()).toBe(1);

    clock.runTimers();
    expect(transport.sent).toHaveLength(2);
    expect(transport.sent[1]?.events).toHaveLength(1);
  });

  it('uses a one-second wait by default', () => {
    vi.useFakeTimers();
    try {
      const transport = recordingTransport();
      const client = createAnalyticsClient({ transport, tabId: null, entry: null });
      client.track('game_play_click', { gameId: GAME_ID });
      vi.advanceTimersByTime(ANALYTICS_BATCH_DELAY_MS - 1);
      expect(transport.sent).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(transport.sent).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands what waits to the beacon when the page is left, and cancels the timer', () => {
    const clock = manualClock();
    const transport = recordingTransport();
    const entry = { referrerHost: 'example.com', campaignSource: null, campaignMedium: null };
    const client = createAnalyticsClient({ transport, tabId: TAB_ID, entry, clock });

    client.track('favorite_added', { gameId: GAME_ID });
    client.flush({ leaving: true });

    expect(transport.beaconed).toHaveLength(1);
    expect(transport.beaconed[0]).toMatchObject({ tabId: TAB_ID, entry });
    expect(transport.sent).toEqual([]);
    expect(clock.waiting()).toBe(0);
    client.flush({ leaving: true });
    expect(transport.beaconed).toHaveLength(1);
  });

  it('falls back to a keep-alive request when the browser will not take the beacon', () => {
    const transport = recordingTransport(false);
    const client = createAnalyticsClient({
      transport,
      tabId: null,
      entry: null,
      clock: manualClock(),
    });
    client.track('favorite_removed', { gameId: GAME_ID });
    client.flush({ leaving: true });
    expect(transport.beaconed).toHaveLength(1);
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]).not.toHaveProperty('tabId');
    expect(transport.sent[0]).not.toHaveProperty('entry');
  });

  it('drops an event its schema refuses, alone, and says why', () => {
    const onDrop = vi.fn();
    const transport = recordingTransport();
    const client = createAnalyticsClient({
      transport,
      tabId: null,
      entry: null,
      clock: manualClock(),
      onDrop,
    });

    client.track('game_play_click', { gameId: 'not-an-id' });
    client.track('game_play_click', { gameId: GAME_ID });
    client.flush();

    expect(onDrop).toHaveBeenCalledWith(
      'invalid-event',
      expect.objectContaining({ name: 'game_play_click' }),
    );
    expect(transport.sent[0]?.events).toHaveLength(1);
  });

  it('never throws when the request fails, the beacon throws or the log itself throws', async () => {
    const onDrop = vi.fn(() => {
      throw new Error('log broke');
    });
    const failing: AnalyticsTransport = {
      send: () => Promise.reject(new Error('offline')),
      beacon: () => {
        throw new Error('no beacon');
      },
    };
    const client = createAnalyticsClient({
      transport: failing,
      tabId: null,
      entry: null,
      clock: manualClock(),
      onDrop,
    });

    expect(() => {
      client.track('game_play_click', { gameId: GAME_ID });
      client.flush();
      client.track('game_play_click', { gameId: GAME_ID });
      client.flush({ leaving: true });
    }).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(onDrop).toHaveBeenCalledWith('send-failed', expect.any(Error));
    expect(onDrop).toHaveBeenCalledWith('client-error', expect.any(Error));
    expect(client.pendingCount()).toBe(0);
  });

  it('never throws when sending throws at once, and does not retry', () => {
    const send = vi.fn(() => {
      throw new Error('fetch is gone');
    });
    const client = createAnalyticsClient({
      transport: { send, beacon: () => false },
      tabId: null,
      entry: null,
      clock: manualClock(),
    });
    client.track('game_play_click', { gameId: GAME_ID });
    expect(() => {
      client.flush();
    }).not.toThrow();
    client.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
