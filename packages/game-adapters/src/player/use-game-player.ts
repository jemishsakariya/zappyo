'use client';

/**
 * The GamePlayer in React: one controller per mounted player, read with `useSyncExternalStore`, started on
 * mount and stopped on unmount (which ends a play session and removes the frame). The website draws the
 * stage with `GamePlayerStage` and its own action bar (Restart, Fullscreen) from the same object.
 *
 * Give the player a new React `key` for another game: the controller is made once, for the first `game`.
 */
import type { ProgressData, ZappyoMessage } from '@zappyo/game-sdk';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { AdBreakHost } from '../ads/ad-break-host.js';
import { detectEnvironment, type BrowserEnvironment } from '../checks/environment.js';
import type { FrameHosting } from '../frame/frame-builder.js';
import type { HostDropReason } from '../messaging/host-messenger.js';
import type { GameAdapter, PlayableGame } from '../types.js';
import {
  createPlayerController,
  type PlayerProblem,
  type PlayerView,
} from './player-controller.js';
import type { PlayerClock, PlayerEvent, PlayerListener, PlayerSnapshot } from './player-machine.js';
import { useFullscreen, type FullscreenControls } from './use-fullscreen.js';

type EventOf<Type extends PlayerEvent['type']> = Extract<PlayerEvent, { type: Type }>;

/** The player events the website listens to (game-player.md section 12), plus the full stream. */
export interface GamePlayerEvents {
  readonly onPlayClick?: () => void;
  readonly onLoadStart?: (event: EventOf<'load-start'>) => void;
  readonly onReady?: (event: EventOf<'ready'>) => void;
  readonly onError?: (event: EventOf<'error'>) => void;
  readonly onTimeout?: (event: EventOf<'timeout'>) => void;
  readonly onSessionEnd?: (event: EventOf<'session-end'>) => void;
  /** Every event with the snapshot after it, `unsupported` and `rotate` included (the admin debug log). */
  readonly onEvent?: PlayerListener;
  /** The game cannot be loaded at all (bad data or configuration): log or report the code. */
  readonly onProblem?: (problem: PlayerProblem) => void;
  /** Every message from the game that passed the host's checks. */
  readonly onMessage?: (message: ZappyoMessage) => void;
  /** Every dropped message, with the reason. */
  readonly onDrop?: (reason: HostDropReason, data: unknown) => void;
  /** Keeps the game's saved progress; without it saves are refused (`PlayerControllerCallbacks`). */
  readonly onProgressSave?: (data: ProgressData) => Promise<boolean>;
  /** The game's saved progress; without it loads answer `null`. */
  readonly onProgressLoad?: () => Promise<ProgressData | null>;
  /** Decides and runs ad breaks (`createAdBreakHost`); without it no in-game ad runs. */
  readonly adBreaks?: AdBreakHost;
}

export interface UseGamePlayerOptions extends GamePlayerEvents {
  readonly game: PlayableGame;
  /** Where hosted games live; from the server's configuration (a prop of the page). */
  readonly hosting: FrameHosting;
  /**
   * The admin preview's frame address from the API (`POST …/preview-token`). A new value (a refreshed
   * token) is used from the next frame on, without reloading the game that runs.
   */
  readonly previewSource?: string | undefined;
  readonly maxRetries?: number;
  /** For tests: the loading timer. */
  readonly clock?: PlayerClock;
  /** For tests: the adapters to choose from. */
  readonly adapters?: readonly GameAdapter[];
  /** For tests: what the browser can do. Defaults to `detectEnvironment(window)`. */
  readonly detectEnvironment?: () => BrowserEnvironment;
}

export interface GamePlayerHandle {
  readonly game: PlayableGame;
  readonly view: PlayerView;
  /** The `ref` of the element that goes fullscreen: the stage. */
  readonly bindContainer: (container: HTMLDivElement | null) => void;
  readonly fullscreen: FullscreenControls;
  /** Whether a Fullscreen control should be offered (`isFullscreenAllowed`). */
  readonly canFullscreen: boolean;
  /** Restart is offered while the game is playing. */
  readonly canRestart: boolean;
  readonly play: () => void;
  readonly retry: () => void;
  readonly restart: () => void;
  readonly startOver: () => void;
  /** The iframe's `ref`: follows the frame until React removes it. */
  readonly bindFrame: (frame: HTMLIFrameElement | null) => (() => void) | undefined;
}

/** Calls the event's own prop, then `onEvent`. */
export function routePlayerEvent(
  event: PlayerEvent,
  snapshot: PlayerSnapshot,
  events: GamePlayerEvents,
): void {
  switch (event.type) {
    case 'play-click':
      events.onPlayClick?.();
      break;
    case 'load-start':
      events.onLoadStart?.(event);
      break;
    case 'ready':
      events.onReady?.(event);
      break;
    case 'error':
      events.onError?.(event);
      break;
    case 'timeout':
      events.onTimeout?.(event);
      break;
    case 'session-end':
      events.onSessionEnd?.(event);
      break;
    case 'unsupported':
    case 'rotate-needed':
    case 'rotated':
    case 'pre-game-ad':
      break;
  }
  events.onEvent?.(event, snapshot);
}

export function useGamePlayer(options: UseGamePlayerOptions): GamePlayerHandle {
  const [controller] = useState(() =>
    createPlayerController({
      game: options.game,
      hosting: options.hosting,
      host: () => window,
      detectEnvironment: options.detectEnvironment ?? (() => detectEnvironment(window)),
      ...(options.previewSource === undefined ? {} : { previewSource: options.previewSource }),
      ...(options.adapters === undefined ? {} : { adapters: options.adapters }),
      ...(options.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
      ...(options.clock === undefined ? {} : { clock: options.clock }),
    }),
  );
  const view = useSyncExternalStore(controller.subscribe, controller.getView, controller.getView);
  const containerRef = useRef<HTMLDivElement>(null);
  const bindContainer = useCallback((container: HTMLDivElement | null) => {
    containerRef.current = container;
  }, []);
  const { game } = options;
  const fullscreen = useFullscreen(containerRef, {
    orientation: game.orientation,
    isPhone: view.environment?.deviceType === 'PHONE',
  });

  // First, so `start` below already reports a problem to the current props.
  useEffect(() => {
    controller.setCallbacks({
      onEvent: (event, snapshot) => {
        routePlayerEvent(event, snapshot, options);
      },
      onProblem: (problem) => options.onProblem?.(problem),
      onMessage: (message) => options.onMessage?.(message),
      onDrop: (reason, data) => options.onDrop?.(reason, data),
      // Only when the page has them: without a handler the controller refuses the request at once.
      ...(options.onProgressSave === undefined ? {} : { onProgressSave: options.onProgressSave }),
      ...(options.onProgressLoad === undefined ? {} : { onProgressLoad: options.onProgressLoad }),
      ...(options.adBreaks === undefined ? {} : { adBreaks: options.adBreaks }),
    });
  });

  useEffect(() => {
    controller.start();
    return controller.stop;
  }, [controller]);

  // The controller was made with the first address; only a later, different one is passed on.
  const [firstPreviewSource] = useState(options.previewSource);
  const { previewSource } = options;
  useEffect(() => {
    if (previewSource !== undefined && previewSource !== firstPreviewSource) {
      controller.setPreviewSource(previewSource);
    }
  }, [controller, firstPreviewSource, previewSource]);

  useEffect(() => {
    const onVisibilityChange = (): void => {
      controller.setPageHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [controller]);

  // Stable, or React would detach and attach the frame again on every render.
  const bindFrame = useCallback(
    (frame: HTMLIFrameElement | null) =>
      frame === null ? undefined : controller.attachFrame(frame),
    [controller],
  );

  const { state } = view.snapshot;
  useEffect(() => {
    if (state !== 'rotate') {
      return undefined;
    }
    window.addEventListener('resize', controller.checkOrientation);
    window.addEventListener('orientationchange', controller.checkOrientation);
    return () => {
      window.removeEventListener('resize', controller.checkOrientation);
      window.removeEventListener('orientationchange', controller.checkOrientation);
    };
  }, [controller, state]);

  return {
    game,
    view,
    bindContainer,
    fullscreen,
    canFullscreen: game.isFullscreenAllowed && view.problem === null,
    canRestart: state === 'playing',
    play: controller.play,
    retry: controller.retry,
    restart: controller.restart,
    startOver: controller.startOver,
    bindFrame,
  };
}
