import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createPlayerMachine,
  DEFAULT_MAX_RETRIES,
  PLAYER_STATES,
  PLAYER_TRANSITIONS,
  type PlayerEvent,
  type PlayerInput,
  type PlayerMachine,
  type PlayerState,
} from './player-machine.js';
import { manualClock } from './player.test-helpers.js';

const TIMEOUT_SECONDS = 10;

/** The arrows of the diagram in kyp/frontend/game-player.md section 3, copied by hand. */
const DIAGRAM: ReadonlyArray<[PlayerState, PlayerState]> = [
  ['idle', 'checking'],
  ['checking', 'unsupported'],
  ['checking', 'rotate'],
  ['rotate', 'checking'],
  ['checking', 'loading'],
  ['checking', 'advert'],
  ['advert', 'loading'],
  ['loading', 'playing'],
  ['loading', 'timeout'],
  ['loading', 'error'],
  ['playing', 'error'],
  ['playing', 'loading'],
  ['timeout', 'loading'],
  ['error', 'loading'],
];

/** One input of every type a caller can send. */
const INPUTS: readonly PlayerInput[] = [
  { type: 'PLAY' },
  { type: 'CHECKS_PASSED' },
  { type: 'PRE_GAME_AD' },
  { type: 'AD_FINISHED' },
  { type: 'CHECKS_FAILED', reason: 'needs-keyboard' },
  { type: 'ROTATE_NEEDED' },
  { type: 'ROTATED' },
  { type: 'READY', signal: 'sdk-ready' },
  { type: 'FAILED', reason: 'frame-failed' },
  { type: 'RESTART' },
  { type: 'RETRY' },
];

/** A machine with a manual clock and a log of every event it emitted. */
function setUp(options: { maxRetries?: number } = {}) {
  const time = manualClock();
  const machine = createPlayerMachine({
    loadingTimeoutSeconds: TIMEOUT_SECONDS,
    clock: time.clock,
    ...options,
  });
  const events: PlayerEvent[] = [];
  machine.subscribe((event) => events.push(event));
  return { machine, events, ...time };
}

/** The inputs that lead from `idle` to each state. */
const PATHS: Record<Exclude<PlayerState, 'timeout'>, PlayerInput[]> = {
  idle: [],
  checking: [{ type: 'PLAY' }],
  unsupported: [{ type: 'PLAY' }, { type: 'CHECKS_FAILED', reason: 'no-webgl' }],
  rotate: [{ type: 'PLAY' }, { type: 'ROTATE_NEEDED' }],
  advert: [{ type: 'PLAY' }, { type: 'PRE_GAME_AD' }],
  loading: [{ type: 'PLAY' }, { type: 'CHECKS_PASSED' }],
  playing: [{ type: 'PLAY' }, { type: 'CHECKS_PASSED' }, { type: 'READY', signal: 'sdk-ready' }],
  error: [{ type: 'PLAY' }, { type: 'CHECKS_PASSED' }, { type: 'FAILED', reason: 'frame-failed' }],
};

function reach(state: PlayerState) {
  const setup = setUp();
  const path = state === 'timeout' ? PATHS.loading : PATHS[state];
  path.forEach((input) => {
    setup.machine.send(input);
  });
  if (state === 'timeout') {
    setup.advance(TIMEOUT_SECONDS * 1000);
  }
  expect(setup.machine.getSnapshot().state).toBe(state);
  setup.events.length = 0;
  return setup;
}

function stateAfter(machine: PlayerMachine): PlayerState {
  return machine.getSnapshot().state;
}

describe('the transition table', () => {
  it('has exactly the arrows of the diagram in game-player.md', () => {
    const arrows = PLAYER_STATES.flatMap((from) =>
      Object.values(PLAYER_TRANSITIONS[from]).map((to) => `${from} -> ${to}`),
    );
    expect(arrows.sort()).toEqual(DIAGRAM.map(([from, to]) => `${from} -> ${to}`).sort());
  });

  it('has no way out of unsupported', () => {
    expect(PLAYER_TRANSITIONS.unsupported).toEqual({});
  });
});

describe('createPlayerMachine', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts idle, with nothing loaded and every retry left', () => {
    const { machine } = setUp();
    expect(machine.getSnapshot()).toEqual({
      state: 'idle',
      loadCount: 0,
      retriesLeft: DEFAULT_MAX_RETRIES,
      reason: null,
    });
    expect(DEFAULT_MAX_RETRIES).toBe(3);
  });

  describe.each(PLAYER_STATES)('in %s', (state) => {
    it.each(INPUTS.map((input) => [input.type, input] as const))(
      'moves on %s only along a diagram arrow',
      (_type, input) => {
        const { machine, events } = reach(state);
        const before = machine.getSnapshot();
        machine.send(input);
        const target = Object.hasOwn(PLAYER_TRANSITIONS[state], input.type)
          ? PLAYER_TRANSITIONS[state][input.type]
          : undefined;
        if (target === undefined) {
          // Ignored: same state, the same snapshot object, and no event.
          expect(machine.getSnapshot()).toBe(before);
          expect(events).toEqual([]);
        } else {
          expect(stateAfter(machine)).toBe(target);
          expect(events.length).toBeGreaterThan(0);
        }
      },
    );
  });

  it('emits one event per move, in order, through a whole visit', () => {
    const { machine, events, advance } = setUp();
    machine.send({ type: 'PLAY' });
    machine.send({ type: 'ROTATE_NEEDED' });
    machine.send({ type: 'ROTATED' });
    machine.send({ type: 'CHECKS_PASSED' });
    advance(400);
    machine.send({ type: 'READY', signal: 'sdk-ready' });
    advance(60_000);
    machine.send({ type: 'RESTART' });
    advance(300);
    machine.send({ type: 'READY', signal: 'frame-load' });
    advance(5_000);
    machine.send({ type: 'FAILED', reason: 'game-error' });
    machine.send({ type: 'RETRY' });

    expect(events).toEqual([
      { type: 'play-click' },
      { type: 'rotate-needed' },
      { type: 'rotated' },
      { type: 'load-start', loadCount: 1, cause: 'play' },
      { type: 'ready', loadMs: 400, signal: 'sdk-ready' },
      { type: 'session-end', durationMs: 60_000, cause: 'restart' },
      { type: 'load-start', loadCount: 2, cause: 'restart' },
      { type: 'ready', loadMs: 300, signal: 'frame-load' },
      { type: 'session-end', durationMs: 5_000, cause: 'error' },
      { type: 'error', reason: 'game-error', during: 'playing' },
      { type: 'load-start', loadCount: 3, cause: 'retry' },
    ]);
  });

  describe('the pre-game ad (advert)', () => {
    it('sits between the checks and loading, and starts no loading timer', () => {
      const { machine, events, liveTimers } = reach('checking');
      machine.send({ type: 'PRE_GAME_AD' });
      expect(events).toEqual([{ type: 'pre-game-ad' }]);
      expect(machine.getSnapshot()).toEqual({
        state: 'advert',
        loadCount: 0,
        retriesLeft: DEFAULT_MAX_RETRIES,
        reason: null,
      });
      expect(liveTimers()).toBe(0);
    });

    it('always goes on to loading, as a load started by Play, with the full loading timer', () => {
      const { machine, events, advance } = reach('advert');
      machine.send({ type: 'AD_FINISHED' });
      expect(events).toEqual([{ type: 'load-start', loadCount: 1, cause: 'play' }]);
      expect(machine.getSnapshot()).toMatchObject({ state: 'loading', loadCount: 1 });
      advance(TIMEOUT_SECONDS * 1000 - 1);
      expect(stateAfter(machine)).toBe('loading');
      advance(1);
      expect(stateAfter(machine)).toBe('timeout');
    });

    it('can only be left by AD_FINISHED: no other input moves it', () => {
      const { machine, events } = reach('advert');
      for (const input of INPUTS.filter(({ type }) => type !== 'AD_FINISHED')) {
        machine.send(input);
      }
      expect(stateAfter(machine)).toBe('advert');
      expect(events).toEqual([]);
    });

    it('ignores AD_FINISHED outside the advert state', () => {
      const { machine, events } = reach('checking');
      machine.send({ type: 'AD_FINISHED' });
      expect(stateAfter(machine)).toBe('checking');
      expect(events).toEqual([]);
    });
  });

  it('reports the failed check, and keeps it as the reason', () => {
    const { machine, events } = reach('checking');
    machine.send({ type: 'CHECKS_FAILED', reason: 'needs-keyboard' });
    expect(events).toEqual([{ type: 'unsupported', reason: 'needs-keyboard' }]);
    expect(machine.getSnapshot()).toMatchObject({ state: 'unsupported', reason: 'needs-keyboard' });
  });

  it('reports a failure while loading without ending a session', () => {
    const { machine, events } = reach('loading');
    machine.send({ type: 'FAILED', reason: 'frame-failed' });
    expect(events).toEqual([{ type: 'error', reason: 'frame-failed', during: 'loading' }]);
    expect(machine.getSnapshot()).toMatchObject({ state: 'error', reason: 'frame-failed' });
  });

  it('clears the reason when it loads again', () => {
    const { machine } = reach('error');
    machine.send({ type: 'RETRY' });
    expect(machine.getSnapshot()).toMatchObject({ state: 'loading', reason: null });
  });

  describe('the loading timeout', () => {
    it('fires after the configured seconds, not before', () => {
      const { machine, events, advance } = reach('loading');
      advance(TIMEOUT_SECONDS * 1000 - 1);
      expect(stateAfter(machine)).toBe('loading');
      advance(1);
      expect(stateAfter(machine)).toBe('timeout');
      expect(events).toEqual([{ type: 'timeout', seconds: TIMEOUT_SECONDS }]);
    });

    it('stops once the game is ready or has failed', () => {
      for (const input of [
        { type: 'READY', signal: 'sdk-ready' },
        { type: 'FAILED', reason: 'frame-failed' },
      ] as const) {
        const { machine, advance, liveTimers } = reach('loading');
        machine.send(input);
        expect(liveTimers()).toBe(0);
        const after = machine.getSnapshot();
        advance(TIMEOUT_SECONDS * 1000);
        expect(machine.getSnapshot()).toBe(after);
      }
    });

    it('starts again, in full, on every load', () => {
      const { machine, advance } = reach('timeout');
      machine.send({ type: 'RETRY' });
      advance(TIMEOUT_SECONDS * 1000 - 1);
      expect(stateAfter(machine)).toBe('loading');
      advance(1);
      expect(stateAfter(machine)).toBe('timeout');
    });

    it('uses the system timer when no clock is given', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      const machine = createPlayerMachine({ loadingTimeoutSeconds: 5 });
      const events: PlayerEvent[] = [];
      machine.subscribe((event) => events.push(event));
      PATHS.loading.forEach((input) => {
        machine.send(input);
      });
      vi.advanceTimersByTime(4_999);
      expect(stateAfter(machine)).toBe('loading');
      vi.advanceTimersByTime(1);
      expect(stateAfter(machine)).toBe('timeout');

      machine.send({ type: 'RETRY' });
      vi.advanceTimersByTime(250);
      machine.send({ type: 'READY', signal: 'sdk-ready' });
      vi.advanceTimersByTime(10_000);
      expect(stateAfter(machine)).toBe('playing');
      expect(events.at(-1)).toEqual({ type: 'ready', loadMs: 250, signal: 'sdk-ready' });
    });
  });

  describe('retry', () => {
    it('works three times in a row, then is ignored', () => {
      const { machine, advance } = reach('timeout');
      for (const retriesLeft of [2, 1, 0]) {
        machine.send({ type: 'RETRY' });
        expect(machine.getSnapshot()).toMatchObject({ state: 'loading', retriesLeft });
        advance(TIMEOUT_SECONDS * 1000);
      }
      const spent = machine.getSnapshot();
      expect(spent).toMatchObject({ state: 'timeout', retriesLeft: 0, loadCount: 4 });
      machine.send({ type: 'RETRY' });
      expect(machine.getSnapshot()).toBe(spent);
    });

    it('counts timeouts and errors together', () => {
      const { machine, advance } = reach('error');
      machine.send({ type: 'RETRY' });
      advance(TIMEOUT_SECONDS * 1000);
      machine.send({ type: 'RETRY' });
      machine.send({ type: 'FAILED', reason: 'frame-failed' });
      machine.send({ type: 'RETRY' });
      machine.send({ type: 'FAILED', reason: 'frame-failed' });
      machine.send({ type: 'RETRY' });
      expect(machine.getSnapshot()).toMatchObject({ state: 'error', retriesLeft: 0 });
    });

    it('gets every retry back once the game is ready', () => {
      const { machine } = reach('error');
      machine.send({ type: 'RETRY' });
      expect(machine.getSnapshot().retriesLeft).toBe(2);
      machine.send({ type: 'READY', signal: 'sdk-ready' });
      expect(machine.getSnapshot().retriesLeft).toBe(DEFAULT_MAX_RETRIES);
    });

    it('never works when the limit is 0', () => {
      const { machine } = setUp({ maxRetries: 0 });
      PATHS.error.forEach((input) => {
        machine.send(input);
      });
      machine.send({ type: 'RETRY' });
      expect(stateAfter(machine)).toBe('error');
    });

    it('does not use up a retry on restart', () => {
      const { machine } = reach('playing');
      machine.send({ type: 'RESTART' });
      expect(machine.getSnapshot()).toMatchObject({
        state: 'loading',
        loadCount: 2,
        retriesLeft: DEFAULT_MAX_RETRIES,
      });
    });
  });

  it('restarts from playing into a new load with its own timer', () => {
    const { machine, events, advance } = reach('playing');
    advance(1_000);
    machine.send({ type: 'RESTART' });
    expect(events).toEqual([
      { type: 'session-end', durationMs: 1_000, cause: 'restart' },
      { type: 'load-start', loadCount: 2, cause: 'restart' },
    ]);
    advance(TIMEOUT_SECONDS * 1000);
    expect(stateAfter(machine)).toBe('timeout');
  });

  it('gives a new snapshot object after each move', () => {
    const { machine } = setUp();
    const idle = machine.getSnapshot();
    machine.send({ type: 'PLAY' });
    expect(machine.getSnapshot()).not.toBe(idle);
    expect(idle.state).toBe('idle');
  });

  it('ignores an input type it does not know, also one named like an object property', () => {
    const { machine, events } = setUp();
    const before = machine.getSnapshot();
    for (const type of ['toString', 'constructor', 'TIMED_OUT', 'JUMP']) {
      const forged: unknown = { type };
      Reflect.apply(machine.send, machine, [forged]);
    }
    expect(machine.getSnapshot()).toBe(before);
    expect(events).toEqual([]);
  });

  it('still takes inputs after its clock threw', () => {
    let isBroken = true;
    const machine = createPlayerMachine({
      loadingTimeoutSeconds: 5,
      clock: {
        now: () => 0,
        schedule: () => {
          if (isBroken) {
            throw new Error('no timers');
          }
          return () => undefined;
        },
      },
    });
    machine.send({ type: 'PLAY' });
    expect(() => {
      machine.send({ type: 'CHECKS_PASSED' });
    }).toThrow('no timers');
    expect(stateAfter(machine)).toBe('checking');
    isBroken = false;
    machine.send({ type: 'CHECKS_PASSED' });
    expect(stateAfter(machine)).toBe('loading');
  });

  describe('listeners', () => {
    it('all hear the moves in the same order when one sends an input', () => {
      const { machine, events } = setUp();
      const heardFirst: string[] = [];
      machine.subscribe((event, snapshot) => {
        heardFirst.push(`${event.type}@${snapshot.state}`);
        if (event.type === 'play-click') {
          machine.send({ type: 'CHECKS_PASSED' });
        }
      });
      const heardLast: string[] = [];
      machine.subscribe((event, snapshot) => heardLast.push(`${event.type}@${snapshot.state}`));

      machine.send({ type: 'PLAY' });

      const expected = ['play-click@checking', 'load-start@loading'];
      expect(heardFirst).toEqual(expected);
      expect(heardLast).toEqual(expected);
      expect(events.map((event) => event.type)).toEqual(['play-click', 'load-start']);
    });

    it('keeps going when one throws, and reports the error later', () => {
      const reported: Array<() => void> = [];
      vi.stubGlobal('queueMicrotask', (callback: () => void) => reported.push(callback));
      const time = manualClock();
      const machine = createPlayerMachine({ loadingTimeoutSeconds: 5, clock: time.clock });
      const failure = new Error('listener broke');
      machine.subscribe(() => {
        throw failure;
      });
      const heard: string[] = [];
      machine.subscribe((event) => heard.push(event.type));

      machine.send({ type: 'PLAY' });
      machine.send({ type: 'CHECKS_PASSED' });

      expect(heard).toEqual(['play-click', 'load-start']);
      expect(stateAfter(machine)).toBe('loading');
      expect(reported).toHaveLength(2);
      expect(reported[0]).toThrow(failure);
    });

    it('stop hearing after unsubscribing', () => {
      const { machine } = setUp();
      const heard: string[] = [];
      const stop = machine.subscribe((event) => heard.push(event.type));
      machine.send({ type: 'PLAY' });
      stop();
      machine.send({ type: 'CHECKS_PASSED' });
      expect(heard).toEqual(['play-click']);
    });
  });

  describe('dispose', () => {
    it('ends a running session and then ignores everything', () => {
      const { machine, events, advance } = reach('playing');
      advance(2_500);
      machine.dispose();
      expect(events).toEqual([{ type: 'session-end', durationMs: 2_500, cause: 'leave' }]);

      const last = machine.getSnapshot();
      machine.send({ type: 'RESTART' });
      machine.dispose();
      expect(machine.getSnapshot()).toBe(last);
      expect(events).toHaveLength(1);
    });

    it('stops the loading timer and ends no session while loading', () => {
      const { machine, events, advance, liveTimers } = reach('loading');
      machine.dispose();
      expect(liveTimers()).toBe(0);
      advance(TIMEOUT_SECONDS * 1000);
      expect(stateAfter(machine)).toBe('loading');
      expect(events).toEqual([]);
    });

    it('from inside a listener drops the waiting inputs and the other listeners', () => {
      const { machine } = setUp();
      const heardFirst: string[] = [];
      machine.subscribe((event) => {
        heardFirst.push(event.type);
        machine.send({ type: 'CHECKS_PASSED' });
        machine.dispose();
      });
      const heardLast: string[] = [];
      machine.subscribe((event) => heardLast.push(event.type));

      machine.send({ type: 'PLAY' });

      expect(heardFirst).toEqual(['play-click']);
      expect(heardLast).toEqual([]);
      expect(stateAfter(machine)).toBe('checking');
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses a loading timeout of %s seconds',
    (loadingTimeoutSeconds) => {
      expect(() => createPlayerMachine({ loadingTimeoutSeconds })).toThrow(RangeError);
    },
  );

  it.each([-1, 1.5, Number.NaN])('refuses a retry limit of %s', (maxRetries) => {
    expect(() => createPlayerMachine({ loadingTimeoutSeconds: 5, maxRetries })).toThrow(RangeError);
  });
});
