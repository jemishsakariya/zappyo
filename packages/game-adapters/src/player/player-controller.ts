/**
 * Everything the GamePlayer does, without React (kyp/frontend/game-player.md sections 3 to 12), so it is
 * tested alone. The React layer (`useGamePlayer`) only draws `getView()` and passes the visitor's actions
 * and the page's events in.
 *
 * - The adapter and the frame are worked out once, when the controller is created: a game that cannot be
 *   loaded (no adapter, or a `FrameBuildError`) is a `problem`, shown as the error screen; Play is never
 *   offered and the machine never starts.
 * - Play runs the adapter's checks at once, with the browser read by `detectEnvironment`.
 * - The iframe is drawn by React in `loading` and `playing`; `attachFrame` follows it through the adapter
 *   and its cleanup stops following it. A new `frameKey` means a new frame (Retry, Restart).
 * - A request from the game is answered by the page's handler when it has one (`onProgressSave`,
 *   `onProgressLoad`, `adBreaks`); without one it is refused at once, so the SDK is never left waiting.
 * - Ad breaks (P5-FE-08, P5-FE-10; ads-and-consent.md section 5): the page's `adBreaks` host decides and
 *   runs them. A mid-game `ad_request` the host refuses is answered `unavailable` at once, without a
 *   pause; an allowed one pauses the game (`host_pause`, `reason: 'ad'`), runs, resumes the game and
 *   answers. When the checks pass, an allowed pre-game ad runs in the `advert` state before the frame
 *   loads. Either way a break that never ends is stopped by `AD_BREAK_GUARD_MS`, and only one runs at once.
 * - The admin preview gives `previewSource`, the API's private preview URL: the frame loads that address
 *   (checked by `buildPreviewFrameSpec`) instead of the public one, and messages are expected from the
 *   preview host. A new source (a refreshed token) is used from the next frame on, so the game that is
 *   running is never reloaded under the admin.
 */
import type { ProgressData, ZappyoMessage } from '@zappyo/game-sdk';

import { AD_UNAVAILABLE, type AdBreakAnswer, type AdBreakHost } from '../ads/ad-break-host.js';
import type { InGameAdRequest } from '../ads/in-game-ad-decision.js';
import type { BrowserEnvironment } from '../checks/environment.js';
import {
  buildPreviewFrameSpec,
  FrameBuildError,
  type FrameBuildErrorCode,
  type FrameHosting,
  type FrameSpec,
} from '../frame/frame-builder.js';
import type { HostDropReason, HostMessenger, HostWindow } from '../messaging/host-messenger.js';
import { GAME_ADAPTERS, resolveAdapter } from '../registry.js';
import type {
  AdapterHandle,
  FrameElement,
  GameAdapter,
  LoadWarning,
  PlayableGame,
} from '../types.js';
import {
  createPlayerMachine,
  SYSTEM_PLAYER_CLOCK,
  type PlayerClock,
  type PlayerListener,
  type PlayerMachine,
  type PlayerSnapshot,
} from './player-machine.js';

/**
 * The longest an ad break may hold the player before it goes on without the provider's answer. Longer than
 * the ad registry's own limit (90 s), so the provider's timeout normally comes first, and shorter than the
 * SDK's wait for `ad_result` (`AD_TIMEOUT_MS`, 120 s), so the game always hears the host's answer.
 */
export const AD_BREAK_GUARD_MS = 110_000;

/** The ad that may run between Play and loading (P5-FE-10): an interstitial, never a rewarded ad. */
export const PRE_GAME_AD_REQUEST: InGameAdRequest = { format: 'INTERSTITIAL', moment: 'pre-game' };

/** The SDK's ad types and the formats the host decides with. */
const SDK_AD_FORMATS = { interstitial: 'INTERSTITIAL', rewarded: 'REWARDED' } as const;

/** Why a game cannot be loaded at all: no adapter for it, or the frame could not be built safely. */
export type PlayerProblem = FrameBuildErrorCode | 'no-adapter';

/** What the player draws. A new object after every change, never changed. */
export interface PlayerView {
  readonly snapshot: PlayerSnapshot;
  /** The progress the game reported for the current frame, 0 to 100; `null` until it reports any. */
  readonly progress: number | null;
  /** The iframe's attributes; `null` when there is a problem. */
  readonly frameSpec: FrameSpec | null;
  readonly problem: PlayerProblem | null;
  /** The browser, once the player has started on the page; `null` before (and on the server). */
  readonly environment: BrowserEnvironment | null;
  /** What the visitor should know before playing (`adapter.warnings`). */
  readonly warnings: readonly LoadWarning[];
  /** Changes whenever a new frame must replace the current one: the iframe's React key. */
  readonly frameKey: string;
  /** The ad break that runs now (the page draws its ad over the stage); `null` when none runs. */
  readonly adBreak: InGameAdRequest | null;
}

export interface PlayerControllerOptions {
  readonly game: PlayableGame;
  readonly hosting: FrameHosting;
  /**
   * The admin preview's frame address, from `POST …/preview-token` (P2-BE-19). Only for a hosted game;
   * the website never gives one.
   */
  readonly previewSource?: string;
  /** The page's window, where game messages arrive. Read only once a frame exists, never on the server. */
  readonly host: () => HostWindow;
  /** Reads the browser (`detectEnvironment(window)` in the page). */
  readonly detectEnvironment: () => BrowserEnvironment;
  readonly adapters?: readonly GameAdapter[];
  readonly maxRetries?: number;
  readonly clock?: PlayerClock;
}

/** Where the player's news goes. Replaced on every render, so the latest props are always called. */
export interface PlayerControllerCallbacks {
  /** Every player event (game-player.md section 3), with the snapshot after it. */
  readonly onEvent?: PlayerListener;
  /** Called when the player starts on a page with a game that cannot be loaded. */
  readonly onProblem?: (problem: PlayerProblem) => void;
  /** Every message from the game that passed the host's checks (the admin preview's debug log). */
  readonly onMessage?: (message: ZappyoMessage) => void;
  /** Every dropped message, with the reason. */
  readonly onDrop?: (reason: HostDropReason, data: unknown) => void;
  /**
   * Keeps the game's saved progress (SDK `saveProgress`): resolves `true` once it is kept. Without it every
   * save is refused. A rejection is a refusal.
   */
  readonly onProgressSave?: (data: ProgressData) => Promise<boolean>;
  /**
   * The game's saved progress (SDK `loadProgress`), `null` when there is none. Without it every load
   * answers `null`. A rejection answers `null`.
   */
  readonly onProgressLoad?: () => Promise<ProgressData | null>;
  /**
   * Decides and runs ad breaks (`createAdBreakHost`). Without it every `ad_request` is refused and no
   * pre-game ad runs.
   */
  readonly adBreaks?: AdBreakHost;
}

export interface PlayerController {
  readonly getView: () => PlayerView;
  /** Calls `onChange` after every change of the view. Returns a function that stops it. */
  readonly subscribe: (onChange: () => void) => () => void;
  readonly setCallbacks: (callbacks: PlayerControllerCallbacks) => void;
  /** The player is on the page: read the browser and report a problem. Safe to call again after `stop`. */
  readonly start: () => void;
  /** The player left the page: ends a play session and stops following the frame. */
  readonly stop: () => void;
  /** The visitor pressed Play: the checks run at once. */
  readonly play: () => void;
  readonly retry: () => void;
  readonly restart: () => void;
  /** A new player from `idle`, for the offline screen's Try again (section 7). */
  readonly startOver: () => void;
  /** In `rotate`: reads the browser again and goes on once the device is held the right way. */
  readonly checkOrientation: () => void;
  /**
   * Pauses the game while the page is hidden and resumes it when shown (`reason: 'visibility'`). While an
   * ad break holds the game it sends nothing: the break's own resume waits for a shown page.
   */
  readonly setPageHidden: (isHidden: boolean) => void;
  /** Follows the iframe React created for the current `frameKey`. Returns the function that stops it. */
  readonly attachFrame: (frame: FrameElement) => () => void;
  /**
   * A new preview address for the same build (the old token is about to run out). Used from the next frame
   * on; the running game keeps its frame. An address that is refused is a `problem`.
   */
  readonly setPreviewSource: (previewSource: string) => void;
}

type Preparation =
  | { readonly adapter: GameAdapter; readonly frameSpec: FrameSpec; readonly problem: null }
  | { readonly adapter: null; readonly frameSpec: null; readonly problem: PlayerProblem };

/** The frame of public play (the adapter's), or of a private preview when a source is given. */
function buildFrame(
  adapter: GameAdapter,
  game: PlayableGame,
  hosting: FrameHosting,
  previewSource: string | undefined,
): FrameSpec {
  if (previewSource === undefined) {
    return adapter.buildFrame(game, hosting);
  }
  if (game.integrationMethod === 'EXTERNAL_URL') {
    throw new FrameBuildError('not-hosted', 'Only a hosted build has a private preview.');
  }
  return buildPreviewFrameSpec(game, previewSource, hosting);
}

/**
 * Answers a request from the game: saved progress through the page's handlers when it has them, anything
 * else with its refusal. An answer that comes after the frame was replaced is dropped by the messenger.
 */
function answerRequest(
  messenger: HostMessenger,
  message: ZappyoMessage,
  callbacks: PlayerControllerCallbacks,
  onAdRequest: (request: InGameAdRequest, requestId: string) => void,
): void {
  const { requestId } = message;
  if (requestId === undefined) {
    return;
  }
  const { onProgressSave, onProgressLoad } = callbacks;
  if (message.type === 'progress_save') {
    if (onProgressSave === undefined) {
      messenger.refuse('progress_save', requestId);
      return;
    }
    onProgressSave(message.payload.data).then(
      (ok) => messenger.answer('progress_save', requestId, { ok }),
      () => messenger.refuse('progress_save', requestId),
    );
  } else if (message.type === 'progress_load') {
    if (onProgressLoad === undefined) {
      messenger.refuse('progress_load', requestId);
      return;
    }
    onProgressLoad().then(
      (data) => messenger.answer('progress_load', requestId, { data }),
      () => messenger.refuse('progress_load', requestId),
    );
  } else if (message.type === 'ad_request') {
    onAdRequest({ format: SDK_AD_FORMATS[message.payload.adType], moment: 'mid-game' }, requestId);
  }
}

/** Whether the page's host allows this ad now. A host that throws allows nothing. */
function isAdAllowed(adBreaks: AdBreakHost, request: InGameAdRequest): boolean {
  try {
    return adBreaks.decide(request).allowed;
  } catch {
    return false;
  }
}

/** The frame for this adapter, or the `FrameBuildError` code as the problem. Other errors are bugs. */
function prepareFrame(
  adapter: GameAdapter,
  game: PlayableGame,
  hosting: FrameHosting,
  previewSource: string | undefined,
): Preparation {
  try {
    return { adapter, frameSpec: buildFrame(adapter, game, hosting, previewSource), problem: null };
  } catch (error) {
    if (error instanceof FrameBuildError) {
      return { adapter: null, frameSpec: null, problem: error.code };
    }
    throw error;
  }
}

function prepare(
  game: PlayableGame,
  hosting: FrameHosting,
  adapters: readonly GameAdapter[],
  previewSource: string | undefined,
): Preparation {
  const adapter = resolveAdapter(game, adapters);
  if (adapter === null) {
    return { adapter: null, frameSpec: null, problem: 'no-adapter' };
  }
  return prepareFrame(adapter, game, hosting, previewSource);
}

export function createPlayerController(options: PlayerControllerOptions): PlayerController {
  const { game, hosting, detectEnvironment } = options;
  const clock = options.clock ?? SYSTEM_PLAYER_CLOCK;
  let preparation = prepare(
    game,
    hosting,
    options.adapters ?? GAME_ADAPTERS,
    options.previewSource,
  );
  const onChangeListeners = new Set<() => void>();
  let callbacks: PlayerControllerCallbacks = {};
  /** Counts the machines, so a frame of an earlier machine never shares a key with a new one. */
  let generation = 0;
  let isStopped = false;
  let handle: AdapterHandle | null = null;
  let isPageHidden = false;
  /** Ends the ad break that runs now with "no ad"; `null` when none runs. */
  let endAdBreak: (() => void) | null = null;

  function update(changes: Partial<PlayerView>): void {
    view = { ...view, ...changes };
    for (const onChange of [...onChangeListeners]) {
      onChange();
    }
  }

  function frameKeyOf(snapshot: PlayerSnapshot): string {
    return `${generation}:${snapshot.loadCount}`;
  }

  function newMachine(): PlayerMachine {
    generation += 1;
    const created = createPlayerMachine({
      loadingTimeoutSeconds: game.loadingTimeoutSeconds,
      ...(options.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
      ...(options.clock === undefined ? {} : { clock: options.clock }),
    });
    created.subscribe((event, snapshot) => {
      const frameKey = frameKeyOf(snapshot);
      update({
        snapshot,
        frameKey,
        // A new frame takes the newest preview address; the current one keeps the address it loaded.
        ...(frameKey === view.frameKey ? {} : { frameSpec: preparation.frameSpec }),
        ...(event.type === 'load-start' ? { progress: null } : {}),
      });
      callbacks.onEvent?.(event, snapshot);
    });
    return created;
  }

  let machine = newMachine();
  let view: PlayerView = {
    snapshot: machine.getSnapshot(),
    progress: null,
    frameSpec: preparation.frameSpec,
    problem: preparation.problem,
    environment: null,
    warnings: [],
    frameKey: frameKeyOf(machine.getSnapshot()),
    adBreak: null,
  };

  /**
   * Runs one allowed ad break and calls `finish` once with the game's answer: the host's, or "no ad" when
   * the host fails, the guard runs out or the player stops.
   */
  function runAdBreak(
    adBreaks: AdBreakHost,
    request: InGameAdRequest,
    finish: (answer: AdBreakAnswer) => void,
  ): void {
    let isDone = false;
    const done = (answer: AdBreakAnswer): void => {
      if (isDone) {
        return;
      }
      isDone = true;
      cancelGuard();
      endAdBreak = null;
      update({ adBreak: null });
      finish(answer);
    };
    const cancelGuard = clock.schedule(() => {
      done(AD_UNAVAILABLE);
    }, AD_BREAK_GUARD_MS);
    endAdBreak = () => {
      done(AD_UNAVAILABLE);
    };
    update({ adBreak: request });
    // Through a promise, so a host that throws at once is a failure like a rejection.
    Promise.resolve()
      .then(() => adBreaks.run(request))
      .then(done, () => {
        done(AD_UNAVAILABLE);
      });
  }

  /** A mid-game `requestAd`: refused at once unless the host allows it while the game plays. */
  function answerAdRequest(
    messenger: HostMessenger,
    request: InGameAdRequest,
    requestId: string,
  ): void {
    const { adBreaks } = callbacks;
    const isPlaying = machine.getSnapshot().state === 'playing';
    if (
      adBreaks === undefined ||
      !isPlaying ||
      endAdBreak !== null ||
      !isAdAllowed(adBreaks, request)
    ) {
      messenger.refuse('ad_request', requestId);
      return;
    }
    messenger.send('host_pause', { reason: 'ad' });
    runAdBreak(adBreaks, request, (answer) => {
      // A hidden page keeps the game paused; showing the page resumes it (`setPageHidden`).
      if (!isPageHidden) {
        messenger.send('host_resume', { reason: 'ad' });
      }
      messenger.answer('ad_request', requestId, answer);
    });
  }

  /** The checks passed: the pre-game ad when the host allows one, then the game loads whatever it came to. */
  function startLoading(): void {
    const { adBreaks } = callbacks;
    if (adBreaks === undefined || !isAdAllowed(adBreaks, PRE_GAME_AD_REQUEST)) {
      machine.send({ type: 'CHECKS_PASSED' });
      return;
    }
    const forMachine = machine;
    forMachine.send({ type: 'PRE_GAME_AD' });
    runAdBreak(adBreaks, PRE_GAME_AD_REQUEST, () => {
      forMachine.send({ type: 'AD_FINISHED' });
    });
  }

  /** In `checking`: the adapter's checks decide the next state. */
  function runChecks(environment: BrowserEnvironment): void {
    if (preparation.adapter === null || machine.getSnapshot().state !== 'checking') {
      return;
    }
    const result = preparation.adapter.checkSupport(game, environment);
    if (result.outcome === 'pass') {
      startLoading();
    } else if (result.outcome === 'rotate') {
      machine.send({ type: 'ROTATE_NEEDED' });
    } else {
      machine.send({ type: 'CHECKS_FAILED', reason: result.reason });
    }
  }

  function detach(): void {
    handle?.detach();
    handle = null;
  }

  function stop(): void {
    detach();
    machine.dispose();
    // After the machine and the messenger are gone, so ending the break neither loads nor answers.
    endAdBreak?.();
    isStopped = true;
  }

  function start(): void {
    if (isStopped) {
      isStopped = false;
      machine = newMachine();
      update({ snapshot: machine.getSnapshot(), frameKey: frameKeyOf(machine.getSnapshot()) });
    }
    const environment = detectEnvironment();
    update({
      environment,
      warnings: preparation.adapter?.warnings(game, environment) ?? [],
    });
    if (preparation.problem !== null) {
      callbacks.onProblem?.(preparation.problem);
    }
  }

  return {
    getView: () => view,
    subscribe: (onChange) => {
      onChangeListeners.add(onChange);
      return () => {
        onChangeListeners.delete(onChange);
      };
    },
    setCallbacks: (next) => {
      callbacks = next;
    },
    start,
    stop,
    play: () => {
      if (preparation.problem !== null) {
        return;
      }
      machine.send({ type: 'PLAY' });
      runChecks(detectEnvironment());
    },
    retry: () => {
      machine.send({ type: 'RETRY' });
    },
    restart: () => {
      machine.send({ type: 'RESTART' });
    },
    startOver: () => {
      stop();
      start();
    },
    checkOrientation: () => {
      if (preparation.adapter === null || machine.getSnapshot().state !== 'rotate') {
        return;
      }
      const environment = detectEnvironment();
      if (preparation.adapter.checkSupport(game, environment).outcome === 'rotate') {
        return;
      }
      machine.send({ type: 'ROTATED' });
      runChecks(environment);
    },
    setPageHidden: (isHidden) => {
      isPageHidden = isHidden;
      if (endAdBreak !== null) {
        return;
      }
      handle?.messenger.send(isHidden ? 'host_pause' : 'host_resume', { reason: 'visibility' });
    },
    attachFrame: (frame) => {
      const { adapter } = preparation;
      // The spec this frame was drawn from, so messages are expected from its own address.
      const { frameSpec } = view;
      if (adapter === null || frameSpec === null || isStopped) {
        return () => undefined;
      }
      detach();
      const forMachine = machine;
      const attached: AdapterHandle = adapter.attach(
        { game, frame, frameSpec, host: options.host() },
        {
          onProgress: (percent) => {
            update({ progress: percent });
          },
          onReady: (signal) => {
            forMachine.send({ type: 'READY', signal });
          },
          onFatalError: () => {
            forMachine.send({ type: 'FAILED', reason: 'game-error' });
          },
          onMessage: (message) => {
            // Called only after `attach` has returned: a message arrives in a later task.
            answerRequest(attached.messenger, message, callbacks, (request, requestId) => {
              answerAdRequest(attached.messenger, request, requestId);
            });
            callbacks.onMessage?.(message);
          },
          onDrop: (reason, data) => {
            callbacks.onDrop?.(reason, data);
          },
        },
      );
      handle = attached;
      return () => {
        if (handle === attached) {
          detach();
        }
      };
    },
    setPreviewSource: (previewSource) => {
      const { adapter } = preparation;
      if (adapter === null) {
        return;
      }
      preparation = prepareFrame(adapter, game, hosting, previewSource);
      const { problem } = preparation;
      if (problem !== null) {
        detach();
        update({ frameSpec: null, problem });
        callbacks.onProblem?.(problem);
        return;
      }
      const { state } = machine.getSnapshot();
      if (state !== 'loading' && state !== 'playing') {
        update({ frameSpec: preparation.frameSpec });
      }
    },
  };
}
