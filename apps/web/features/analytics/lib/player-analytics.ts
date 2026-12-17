/**
 * The public game page's player events as analytics events (P7-FE-03; kyp/frontend/game-player.md
 * section 12). Each step a visitor takes is its own event, so the reports can tell "saw the player",
 * "clicked Play", "tried to load", "loaded" and "played" apart:
 *
 * | Player | Analytics |
 * |---|---|
 * | shown on the page | `game_player_load` |
 * | `play-click` | `game_play_click` |
 * | `load-start` (Play, Retry, Restart) | `game_launch_attempt` with the build and the adapter |
 * | `ready` | `game_load_success` with the load time and its signal (`SDK_READY` or `FRAME_LOAD`) |
 * | `timeout`; `error` while loading | `game_load_failure` (`TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR`) |
 * | `session-end`; the tab closed while playing | `game_session_end` with the seconds since ready |
 * | SDK `game_started`, `game_over` (with `LIFECYCLE`) | `game_started`, `game_over` |
 *
 * `unsupported` is not a failure and sends nothing. Only the game page uses this: the admin and submission
 * previews send nothing.
 */
import {
  adapterNameFor,
  type GamePlayerEvents,
  type PlayableGame,
  type PlayerErrorReason,
  type ReadySignal,
} from '@zappyo/game-adapters';
import {
  GAME_LOAD_MAX_MS,
  GAME_SESSION_MAX_SECONDS,
  type ANALYTICS_GAME_ADAPTERS,
  type BrowserEventName,
  type GAME_LOAD_FAILURE_REASONS,
  type GAME_LOAD_SIGNALS,
} from '@zappyo/validation';

import type { BrowserEventProperties } from './analytics-client';

/** The adapter names analytics accepts: the player's own (`AdapterName`), kept in step by a test. */
export type AnalyticsGameAdapter = (typeof ANALYTICS_GAME_ADAPTERS)[number];

/** The game the events name. */
export interface AnalyticsGame {
  readonly gameId: string;
  /** The live build; `null` for a game on another site. */
  readonly buildId: string | null;
  readonly adapter: AnalyticsGameAdapter;
  /** Lifecycle events are relayed only for a game with the SDK's `LIFECYCLE` capability. */
  readonly relaysLifecycle: boolean;
}

/** Records one event (`trackEvent`). */
export type TrackEvent = <Name extends BrowserEventName>(
  name: Name,
  properties: BrowserEventProperties<Name>,
) => void;

/** The player events this needs, and what the page tells it about being left and shown again. */
export interface PlayerAnalytics {
  readonly events: Pick<
    GamePlayerEvents,
    | 'onPlayClick'
    | 'onLoadStart'
    | 'onReady'
    | 'onError'
    | 'onTimeout'
    | 'onSessionEnd'
    | 'onMessage'
  >;
  /** The player appeared on the page. */
  readonly playerShown: () => void;
  /** The page is going away (`pagehide`): a game that plays ends its session here. */
  readonly pageLeft: () => void;
  /** The page came back from the browser's back-forward cache: a game that still plays starts again. */
  readonly pageShown: () => void;
}

const SIGNAL_OF: Readonly<Record<ReadySignal, (typeof GAME_LOAD_SIGNALS)[number]>> = {
  'sdk-ready': 'SDK_READY',
  'frame-load': 'FRAME_LOAD',
};

const FAILURE_OF: Readonly<Record<PlayerErrorReason, (typeof GAME_LOAD_FAILURE_REASONS)[number]>> =
  {
    'frame-failed': 'FRAME_FAILED',
    'game-error': 'GAME_ERROR',
  };

/** The analytics view of a playable game. */
export function analyticsGameOf(game: PlayableGame, gameId: string): AnalyticsGame {
  return {
    gameId,
    buildId: game.integrationMethod === 'EXTERNAL_URL' ? null : game.buildId,
    adapter: adapterNameFor(game),
    relaysLifecycle: game.capabilities.includes('LIFECYCLE'),
  };
}

function wholeNumberUpTo(value: number, maximum: number): number {
  return Math.min(maximum, Math.max(0, Math.round(value)));
}

/** Turns one game's player events into analytics events. `now` is in milliseconds (`performance.now`). */
export function createPlayerAnalytics(
  game: AnalyticsGame,
  track: TrackEvent,
  now: () => number = () => performance.now(),
): PlayerAnalytics {
  const { gameId, buildId } = game;
  /** When the running session started (the game's ready), or `null` while no session runs here. */
  let sessionStartedAt: number | null = null;
  /** Whether the game plays: it was ready and has not stopped since. */
  let isPlaying = false;

  function endSession(durationMs: number): void {
    sessionStartedAt = null;
    track('game_session_end', {
      gameId,
      durationSeconds: wholeNumberUpTo(durationMs / 1_000, GAME_SESSION_MAX_SECONDS),
    });
  }

  return {
    playerShown: () => {
      track('game_player_load', { gameId });
    },
    pageLeft: () => {
      if (sessionStartedAt !== null) {
        endSession(now() - sessionStartedAt);
      }
    },
    pageShown: () => {
      if (isPlaying && sessionStartedAt === null) {
        sessionStartedAt = now();
      }
    },
    events: {
      onPlayClick: () => {
        track('game_play_click', { gameId });
      },
      onLoadStart: () => {
        track('game_launch_attempt', { gameId, buildId, adapter: game.adapter });
      },
      onReady: (event) => {
        isPlaying = true;
        sessionStartedAt = now();
        track('game_load_success', {
          gameId,
          buildId,
          loadMs: wholeNumberUpTo(event.loadMs, GAME_LOAD_MAX_MS),
          signal: SIGNAL_OF[event.signal],
        });
      },
      onTimeout: () => {
        track('game_load_failure', { gameId, buildId, reason: 'TIMEOUT' });
      },
      onError: (event) => {
        // An error while playing ends the session (`session-end`); it was not a failed load.
        if (event.during === 'loading') {
          track('game_load_failure', { gameId, buildId, reason: FAILURE_OF[event.reason] });
        }
      },
      onSessionEnd: () => {
        isPlaying = false;
        // Timed here, from this page's own start: a session already ended when the page was left (and
        // then kept by the back-forward cache) counts only from when the page came back.
        if (sessionStartedAt !== null) {
          endSession(now() - sessionStartedAt);
        }
      },
      onMessage: (message) => {
        if (!game.relaysLifecycle) {
          return;
        }
        if (message.type === 'game_started' || message.type === 'game_over') {
          track(message.type, { gameId });
        }
      },
    },
  };
}
