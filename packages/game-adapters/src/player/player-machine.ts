/**
 * The player's states and the only moves between them (kyp/frontend/game-player.md section 3).
 *
 * Plain code with no React and no DOM, so it is tested alone. The GamePlayer core (P2-FE-10) tells the
 * machine what happened (`send`), draws the state it is in (`getSnapshot`) and passes its events to the
 * website and the admin preview (`subscribe`). A move the diagram does not have is ignored.
 */
import type { UnsupportedReason } from '../checks/checks.js';

export const PLAYER_STATES = [
  'idle',
  'checking',
  'unsupported',
  'rotate',
  'advert',
  'loading',
  'playing',
  'timeout',
  'error',
] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];

/** Why a game stopped: its frame failed to load, or the game itself reported a fatal error. */
export type PlayerErrorReason = 'frame-failed' | 'game-error';

/**
 * What made a game ready (P7-FE-03): its own `game_ready` through the SDK (`sdk-ready`), or, for a game
 * without the SDK, its frame's `load` (`frame-load`), which proves less. Analytics keeps the two apart.
 */
export const READY_SIGNALS = ['sdk-ready', 'frame-load'] as const;
export type ReadySignal = (typeof READY_SIGNALS)[number];

/** What the GamePlayer core tells the machine. */
export type PlayerInput =
  | { type: 'PLAY' }
  | { type: 'CHECKS_PASSED' }
  | { type: 'PRE_GAME_AD' }
  | { type: 'AD_FINISHED' }
  | { type: 'CHECKS_FAILED'; reason: UnsupportedReason }
  | { type: 'ROTATE_NEEDED' }
  | { type: 'ROTATED' }
  | { type: 'READY'; signal: ReadySignal }
  | { type: 'FAILED'; reason: PlayerErrorReason }
  | { type: 'RESTART' }
  | { type: 'RETRY' };

/** The inputs, plus the loading timeout, which only the machine's own timer sends. */
type Move = PlayerInput['type'] | 'TIMED_OUT';

/** Every arrow of the diagram in game-player.md section 3, and no other. */
export const PLAYER_TRANSITIONS: {
  readonly [State in PlayerState]: Readonly<Partial<Record<Move, PlayerState>>>;
} = {
  idle: { PLAY: 'checking' },
  checking: {
    CHECKS_FAILED: 'unsupported',
    ROTATE_NEEDED: 'rotate',
    CHECKS_PASSED: 'loading',
    PRE_GAME_AD: 'advert',
  },
  rotate: { ROTATED: 'checking' },
  // The pre-game ad (P5-FE-10): whatever it comes to, the game loads next.
  advert: { AD_FINISHED: 'loading' },
  unsupported: {},
  loading: { READY: 'playing', TIMED_OUT: 'timeout', FAILED: 'error' },
  playing: { FAILED: 'error', RESTART: 'loading' },
  timeout: { RETRY: 'loading' },
  error: { RETRY: 'loading' },
};

/** Retry works this many times in a row (game-player.md section 3). */
export const DEFAULT_MAX_RETRIES = 3;

/** What the player shows and what it can still offer. A new object after every move, never changed. */
export interface PlayerSnapshot {
  readonly state: PlayerState;
  /** How many times a frame was created for this game: 1 after the first load starts. */
  readonly loadCount: number;
  /** How many more times Retry works. Back to the maximum once the game is ready. */
  readonly retriesLeft: number;
  /** The check's reason code in `unsupported`, the `PlayerErrorReason` in `error`; otherwise `null`. */
  readonly reason: UnsupportedReason | PlayerErrorReason | null;
}

/**
 * What the machine reports: one event per move, plus `session-end` first whenever `playing` is left or the
 * machine is disposed while playing. Game-player.md section 12 says what the website does with each.
 */
export type PlayerEvent =
  | { type: 'play-click' }
  | { type: 'unsupported'; reason: UnsupportedReason }
  | { type: 'rotate-needed' }
  | { type: 'rotated' }
  | { type: 'pre-game-ad' }
  | { type: 'load-start'; loadCount: number; cause: 'play' | 'retry' | 'restart' }
  | { type: 'ready'; loadMs: number; signal: ReadySignal }
  | { type: 'timeout'; seconds: number }
  | { type: 'error'; reason: PlayerErrorReason; during: 'loading' | 'playing' }
  | { type: 'session-end'; durationMs: number; cause: 'restart' | 'error' | 'leave' };

export type PlayerListener = (event: PlayerEvent, snapshot: PlayerSnapshot) => void;

/** Time, made replaceable for tests. `schedule` returns a function that cancels the call. */
export interface PlayerClock {
  now(): number;
  schedule(callback: () => void, milliseconds: number): () => void;
}

/** The real clock: `performance.now()` and `setTimeout`. */
export const SYSTEM_PLAYER_CLOCK: PlayerClock = {
  now: () => performance.now(),
  schedule: (callback, milliseconds) => {
    const handle = setTimeout(callback, milliseconds);
    return () => {
      clearTimeout(handle);
    };
  },
};

export interface PlayerMachineOptions {
  /** Seconds to wait for "ready" before the timeout state: the game's `loadingTimeoutSeconds`. */
  readonly loadingTimeoutSeconds: number;
  /** How many times Retry works in a row. Defaults to `DEFAULT_MAX_RETRIES`. */
  readonly maxRetries?: number;
  readonly clock?: PlayerClock;
}

/** Its functions do not use `this`, so they can be passed on alone (as `useSyncExternalStore` needs). */
export interface PlayerMachine {
  readonly getSnapshot: () => PlayerSnapshot;
  /** Makes the move for this input if the current state has one; otherwise does nothing. */
  readonly send: (input: PlayerInput) => void;
  /** Calls the listener after every move. Returns a function that stops it. */
  readonly subscribe: (listener: PlayerListener) => () => void;
  /**
   * Stops the machine for good, when the player is removed from the page: ends a running play session
   * (`session-end` with cause `leave`), stops the loading timer and ignores every later input.
   */
  readonly dispose: () => void;
}

export function createPlayerMachine(options: PlayerMachineOptions): PlayerMachine {
  const {
    loadingTimeoutSeconds,
    maxRetries = DEFAULT_MAX_RETRIES,
    clock = SYSTEM_PLAYER_CLOCK,
  } = options;
  if (!Number.isFinite(loadingTimeoutSeconds) || loadingTimeoutSeconds <= 0) {
    throw new RangeError('loadingTimeoutSeconds must be a positive number of seconds.');
  }
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError('maxRetries must be a whole number of 0 or more.');
  }

  let snapshot: PlayerSnapshot = {
    state: 'idle',
    loadCount: 0,
    retriesLeft: maxRetries,
    reason: null,
  };
  const listeners = new Set<PlayerListener>();
  // Inputs sent by a listener wait until every listener has heard the current move, so all listeners
  // hear the moves in the same order.
  const pending: Array<PlayerInput | { type: 'TIMED_OUT' }> = [];
  let isMoving = false;
  let isDisposed = false;
  let cancelTimer: (() => void) | null = null;
  let loadStartedAt = 0;
  let playStartedAt = 0;

  function emit(event: PlayerEvent): void {
    for (const listener of [...listeners]) {
      if (isDisposed) {
        return;
      }
      try {
        listener(event, snapshot);
      } catch (error) {
        // One broken listener must not stop the others or the machine; the error is still reported.
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  function stopTimer(): void {
    cancelTimer?.();
    cancelTimer = null;
  }

  function targetOf(move: Move): PlayerState | undefined {
    const moves = PLAYER_TRANSITIONS[snapshot.state];
    return Object.hasOwn(moves, move) ? moves[move] : undefined;
  }

  function step(input: PlayerInput | { type: 'TIMED_OUT' }): void {
    const target = targetOf(input.type);
    if (target === undefined || (input.type === 'RETRY' && snapshot.retriesLeft === 0)) {
      return;
    }
    const from = snapshot.state;
    const now = clock.now();
    const events: PlayerEvent[] = [];
    if (from === 'loading') {
      stopTimer();
    }
    if (from === 'playing') {
      const cause = input.type === 'RESTART' ? 'restart' : 'error';
      events.push({ type: 'session-end', durationMs: now - playStartedAt, cause });
    }

    let next: PlayerSnapshot = { ...snapshot, state: target, reason: null };
    switch (input.type) {
      case 'PLAY':
        events.push({ type: 'play-click' });
        break;
      case 'CHECKS_FAILED':
        next = { ...next, reason: input.reason };
        events.push({ type: 'unsupported', reason: input.reason });
        break;
      case 'ROTATE_NEEDED':
        events.push({ type: 'rotate-needed' });
        break;
      case 'ROTATED':
        events.push({ type: 'rotated' });
        break;
      case 'PRE_GAME_AD':
        events.push({ type: 'pre-game-ad' });
        break;
      case 'CHECKS_PASSED':
      case 'AD_FINISHED':
      case 'RETRY':
      case 'RESTART': {
        const cause = {
          CHECKS_PASSED: 'play',
          AD_FINISHED: 'play',
          RETRY: 'retry',
          RESTART: 'restart',
        } as const;
        const retriesLeft = next.retriesLeft - (input.type === 'RETRY' ? 1 : 0);
        next = { ...next, loadCount: next.loadCount + 1, retriesLeft };
        loadStartedAt = now;
        cancelTimer = clock.schedule(() => {
          run({ type: 'TIMED_OUT' });
        }, loadingTimeoutSeconds * 1000);
        events.push({ type: 'load-start', loadCount: next.loadCount, cause: cause[input.type] });
        break;
      }
      case 'READY':
        next = { ...next, retriesLeft: maxRetries };
        playStartedAt = now;
        events.push({ type: 'ready', loadMs: now - loadStartedAt, signal: input.signal });
        break;
      case 'TIMED_OUT':
        events.push({ type: 'timeout', seconds: loadingTimeoutSeconds });
        break;
      case 'FAILED':
        next = { ...next, reason: input.reason };
        events.push({
          type: 'error',
          reason: input.reason,
          during: from === 'playing' ? 'playing' : 'loading',
        });
        break;
    }
    snapshot = next;
    events.forEach(emit);
  }

  function run(input: PlayerInput | { type: 'TIMED_OUT' }): void {
    if (isDisposed) {
      return;
    }
    pending.push(input);
    if (isMoving) {
      return;
    }
    isMoving = true;
    try {
      for (let next = pending.shift(); next !== undefined; next = pending.shift()) {
        step(next);
      }
    } finally {
      // Only a throwing clock gets here with an error; the machine must still take the next input.
      isMoving = false;
    }
  }

  return {
    getSnapshot: () => snapshot,
    send: run,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      pending.length = 0;
      stopTimer();
      if (snapshot.state === 'playing') {
        emit({ type: 'session-end', durationMs: clock.now() - playStartedAt, cause: 'leave' });
      }
      isDisposed = true;
      listeners.clear();
    },
  };
}
