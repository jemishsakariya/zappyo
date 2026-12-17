import { describe, expect, expectTypeOf, it } from 'vitest';

import { GAME_ADAPTERS, type AdapterName } from '@zappyo/game-adapters';
import { createMessage } from '@zappyo/game-sdk';
import {
  ANALYTICS_GAME_ADAPTERS,
  BrowserAnalyticsEventSchema,
  GAME_LOAD_MAX_MS,
  GAME_SESSION_MAX_SECONDS,
} from '@zappyo/validation';

import { toPlayableGame } from '@/features/game';
import { publicGame } from '@/test/fixtures/public-game';

import {
  analyticsGameOf,
  createPlayerAnalytics,
  type AnalyticsGame,
  type AnalyticsGameAdapter,
} from './player-analytics';

const GAME_ID = '0190f0f0-0000-7000-8000-0000000000aa';
const BUILD_ID = '0190f0f0-0000-7000-8000-000000000001';

type Recorded = { name: string; properties: unknown };

/** Player analytics for a game, with a clock the test moves and every event it records. */
function setUp(overrides: Partial<AnalyticsGame> = {}): {
  analytics: ReturnType<typeof createPlayerAnalytics>;
  recorded: Recorded[];
  advance: (milliseconds: number) => void;
} {
  const recorded: Recorded[] = [];
  let time = 1_000;
  const game: AnalyticsGame = {
    gameId: GAME_ID,
    buildId: BUILD_ID,
    adapter: 'hosted-html5',
    relaysLifecycle: true,
    ...overrides,
  };
  const analytics = createPlayerAnalytics(
    game,
    (name: string, properties: unknown) => {
      recorded.push({ name, properties });
    },
    () => time,
  );
  return {
    analytics,
    recorded,
    advance: (milliseconds) => {
      time += milliseconds;
    },
  };
}

/** Every recorded event must be one the batch schema accepts. */
function expectAllValid(recorded: readonly Recorded[]): void {
  for (const { name, properties } of recorded) {
    const checked = BrowserAnalyticsEventSchema.safeParse({
      name,
      occurredAt: '2026-12-17T10:00:00.000Z',
      properties,
    });
    expect(checked.success, `${name} ${JSON.stringify(properties)}`).toBe(true);
  }
}

describe('player analytics', () => {
  it('turns a visit that loads and plays a game into the funnel events, in order', () => {
    const { analytics, recorded, advance } = setUp();
    const { events } = analytics;

    analytics.playerShown();
    events.onPlayClick?.();
    events.onLoadStart?.({ type: 'load-start', loadCount: 1, cause: 'play' });
    events.onReady?.({ type: 'ready', loadMs: 812.4, signal: 'sdk-ready' });
    events.onMessage?.(createMessage('game_started', {}));
    events.onMessage?.(createMessage('game_over', { score: 12 }));
    advance(65_400);
    events.onSessionEnd?.({ type: 'session-end', durationMs: 1, cause: 'leave' });

    expect(recorded).toEqual([
      { name: 'game_player_load', properties: { gameId: GAME_ID } },
      { name: 'game_play_click', properties: { gameId: GAME_ID } },
      {
        name: 'game_launch_attempt',
        properties: { gameId: GAME_ID, buildId: BUILD_ID, adapter: 'hosted-html5' },
      },
      {
        name: 'game_load_success',
        properties: { gameId: GAME_ID, buildId: BUILD_ID, loadMs: 812, signal: 'SDK_READY' },
      },
      { name: 'game_started', properties: { gameId: GAME_ID } },
      { name: 'game_over', properties: { gameId: GAME_ID } },
      { name: 'game_session_end', properties: { gameId: GAME_ID, durationSeconds: 65 } },
    ]);
    expectAllValid(recorded);
  });

  it('names the frame-load signal, and keeps the load time and session inside the schema limits', () => {
    const { analytics, recorded, advance } = setUp();
    analytics.events.onReady?.({
      type: 'ready',
      loadMs: GAME_LOAD_MAX_MS * 10,
      signal: 'frame-load',
    });
    advance((GAME_SESSION_MAX_SECONDS + 100) * 1_000);
    analytics.events.onSessionEnd?.({ type: 'session-end', durationMs: 1, cause: 'restart' });
    expect(recorded).toEqual([
      {
        name: 'game_load_success',
        properties: {
          gameId: GAME_ID,
          buildId: BUILD_ID,
          loadMs: GAME_LOAD_MAX_MS,
          signal: 'FRAME_LOAD',
        },
      },
      {
        name: 'game_session_end',
        properties: { gameId: GAME_ID, durationSeconds: GAME_SESSION_MAX_SECONDS },
      },
    ]);
    expectAllValid(recorded);
  });

  it('counts a timeout and an error while loading as failed loads, never an error while playing', () => {
    const { analytics, recorded } = setUp({ buildId: null, adapter: 'external-iframe' });
    const { events } = analytics;
    events.onTimeout?.({ type: 'timeout', seconds: 60 });
    events.onError?.({ type: 'error', reason: 'frame-failed', during: 'loading' });
    events.onError?.({ type: 'error', reason: 'game-error', during: 'loading' });
    events.onError?.({ type: 'error', reason: 'game-error', during: 'playing' });
    expect(recorded).toEqual([
      {
        name: 'game_load_failure',
        properties: { gameId: GAME_ID, buildId: null, reason: 'TIMEOUT' },
      },
      {
        name: 'game_load_failure',
        properties: { gameId: GAME_ID, buildId: null, reason: 'FRAME_FAILED' },
      },
      {
        name: 'game_load_failure',
        properties: { gameId: GAME_ID, buildId: null, reason: 'GAME_ERROR' },
      },
    ]);
    expectAllValid(recorded);
  });

  it('relays game_started and game_over only for a game with the LIFECYCLE capability', () => {
    const { analytics, recorded } = setUp({ relaysLifecycle: false });
    analytics.events.onMessage?.(createMessage('game_started', {}));
    analytics.events.onMessage?.(createMessage('game_over', {}));
    expect(recorded).toEqual([]);

    const withLifecycle = setUp();
    withLifecycle.analytics.events.onMessage?.(createMessage('game_ready', {}));
    withLifecycle.analytics.events.onMessage?.(createMessage('game_paused', {}));
    expect(withLifecycle.recorded).toEqual([]);
  });

  it('ends the session when the tab is closed while the game plays, once, and restarts it on return', () => {
    const { analytics, recorded, advance } = setUp();
    analytics.pageLeft();
    expect(recorded).toEqual([]);

    analytics.events.onReady?.({ type: 'ready', loadMs: 100, signal: 'sdk-ready' });
    advance(30_000);
    analytics.pageLeft();
    analytics.pageLeft();
    analytics.pageShown();
    advance(10_000);
    analytics.events.onSessionEnd?.({ type: 'session-end', durationMs: 40_000, cause: 'leave' });
    analytics.pageShown();

    const sessions = recorded.filter((event) => event.name === 'game_session_end');
    expect(sessions).toEqual([
      { name: 'game_session_end', properties: { gameId: GAME_ID, durationSeconds: 30 } },
      { name: 'game_session_end', properties: { gameId: GAME_ID, durationSeconds: 10 } },
    ]);
  });

  it('describes a game for analytics from the public game', () => {
    const hosted = publicGame();
    const hostedGame = analyticsGameOf(toPlayableGame(hosted), GAME_ID);
    expect(hostedGame).toEqual({
      gameId: GAME_ID,
      buildId: hosted.play.integrationMethod === 'EXTERNAL_URL' ? null : hosted.play.buildId,
      adapter: 'hosted-html5',
      relaysLifecycle: false,
    });
    const withLifecycle = publicGame({ play: { ...hosted.play, capabilities: ['LIFECYCLE'] } });
    expect(analyticsGameOf(toPlayableGame(withLifecycle), GAME_ID).relaysLifecycle).toBe(true);
  });

  it('uses exactly the player’s adapter names, so the two lists cannot drift apart', () => {
    expect(GAME_ADAPTERS.map((adapter) => adapter.name).sort()).toEqual(
      [...ANALYTICS_GAME_ADAPTERS].sort(),
    );
    expectTypeOf<AnalyticsGameAdapter>().toEqualTypeOf<AdapterName>();
  });
});
