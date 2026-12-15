import { parseMessage } from '@zappyo/game-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fakePage,
  gameMessage,
  PRODUCTION,
  SAMPLE_EXTERNAL_GAME,
  SAMPLE_GAME,
  type FakePage,
} from '../adapters/adapter.test-helpers.js';
import { hostedHtml5Adapter, SDK_HELLO_GRACE_MS } from '../adapters/hosted-html5.adapter.js';
import type { BrowserEnvironment } from '../checks/environment.js';
import { buildFrameSpec } from '../frame/frame-builder.js';
import type { HostDropReason } from '../messaging/host-messenger.js';
import type { GameAdapter, PlayableGame } from '../types.js';
import {
  createPlayerController,
  type PlayerController,
  type PlayerControllerOptions,
  type PlayerProblem,
} from './player-controller.js';
import type { PlayerEvent } from './player-machine.js';
import { DESKTOP, manualClock, PHONE } from './player.test-helpers.js';

// The hosted adapter waits a moment after `load` for a late SDK hello; these tests run that wait at once.
beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** The frame loads, and the game sent no hello: the grace period passes. */
function loadWithoutSdk(page: { load: () => void }): void {
  page.load();
  vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
}

const ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';

/** A controller on a fake page, with a browser the test can change and a log of what it reported. */
function setUp(options: Partial<PlayerControllerOptions> = {}) {
  const page = fakePage();
  const time = manualClock();
  let environment: BrowserEnvironment = DESKTOP;
  const events: PlayerEvent[] = [];
  const problems: PlayerProblem[] = [];
  const messages: string[] = [];
  const dropped: HostDropReason[] = [];
  const controller = createPlayerController({
    game: SAMPLE_GAME,
    hosting: PRODUCTION,
    host: () => page.host,
    detectEnvironment: () => environment,
    clock: time.clock,
    ...options,
  });
  controller.setCallbacks({
    onEvent: (event) => events.push(event),
    onProblem: (problem) => problems.push(problem),
    onMessage: (message) => messages.push(message.type),
    onDrop: (reason) => dropped.push(reason),
  });
  return {
    page,
    time,
    controller,
    events,
    problems,
    messages,
    dropped,
    setEnvironment: (next: BrowserEnvironment) => {
      environment = next;
    },
    state: () => controller.getView().snapshot.state,
  };
}

/** Says hello as the SDK does and returns the session id from the host's `host_init`. */
function handshake(page: FakePage, origin = ORIGIN): string {
  page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), origin);
  const init = page.posted.at(-1);
  const parsed = parseMessage(init?.message, 'host-to-game');
  if (!parsed.ok || parsed.message.sessionId === undefined) {
    throw new Error('The host did not answer the hello.');
  }
  return parsed.message.sessionId;
}

/** The type of every message the host posted, in order. */
function postedTypes(page: FakePage): string[] {
  return page.posted.map(({ message }) => {
    const parsed = parseMessage(message, 'host-to-game');
    return parsed.ok ? parsed.message.type : 'invalid';
  });
}

function playToLoading(controller: PlayerController, page: FakePage): () => void {
  controller.start();
  controller.play();
  return controller.attachFrame(page.frame);
}

describe('createPlayerController', () => {
  describe('before Play', () => {
    it('starts idle, with the frame built and no browser read yet', () => {
      const { controller } = setUp();
      const view = controller.getView();
      expect(view.snapshot.state).toBe('idle');
      expect(view.frameSpec).toEqual(buildFrameSpec(SAMPLE_GAME, PRODUCTION));
      expect(view.problem).toBeNull();
      expect(view.environment).toBeNull();
      expect(view.warnings).toEqual([]);
      expect(view.progress).toBeNull();
    });

    it('reads the browser on start and gives the adapter warnings', () => {
      const unity: PlayableGame = { ...SAMPLE_GAME, engine: 'UNITY_WEBGL', minMemoryMb: 150 };
      const { controller, setEnvironment } = setUp({ game: unity });
      setEnvironment(PHONE);
      controller.start();
      expect(controller.getView().environment).toBe(PHONE);
      expect(controller.getView().warnings).toEqual(['large-build-on-phone']);
    });

    it('tells subscribers about every change until they stop listening', () => {
      const { controller } = setUp();
      let changes = 0;
      const stop = controller.subscribe(() => {
        changes += 1;
      });
      controller.start();
      expect(changes).toBe(1);
      stop();
      controller.play();
      expect(changes).toBe(1);
    });
  });

  describe('a game that cannot be loaded', () => {
    it('has no adapter: a problem, reported on start, and Play does nothing', () => {
      const { controller, problems, events } = setUp({ adapters: [] });
      expect(controller.getView().problem).toBe('no-adapter');
      expect(controller.getView().frameSpec).toBeNull();
      controller.start();
      expect(problems).toEqual(['no-adapter']);
      controller.play();
      expect(controller.getView().snapshot.state).toBe('idle');
      expect(events).toEqual([]);
    });

    it('has a frame that cannot be built safely: the FrameBuildError code is the problem', () => {
      const { controller, problems } = setUp({
        hosting: { ...PRODUCTION, gameDomain: undefined },
      });
      controller.start();
      expect(controller.getView().problem).toBe('missing-game-domain');
      expect(problems).toEqual(['missing-game-domain']);
    });

    it('lets any other error through: it is a bug, not bad data', () => {
      const broken: GameAdapter = {
        ...hostedHtml5Adapter,
        buildFrame: () => {
          throw new TypeError('bug');
        },
      };
      expect(() => setUp({ adapters: [broken] })).toThrow(TypeError);
    });

    it('never follows a frame', () => {
      const { controller, page } = setUp({ adapters: [] });
      const stop = controller.attachFrame(page.frame);
      expect(page.listenerCount()).toBe(0);
      stop();
    });

    it('does nothing in rotate without an adapter', () => {
      const { controller, state } = setUp({ adapters: [] });
      controller.checkOrientation();
      expect(state()).toBe('idle');
    });
  });

  describe('Play and the checks', () => {
    it('goes to loading when the checks pass, with a new frame key', () => {
      const { controller, events, state } = setUp();
      controller.start();
      const idleKey = controller.getView().frameKey;
      controller.play();
      expect(state()).toBe('loading');
      expect(controller.getView().frameKey).not.toBe(idleKey);
      expect(events.map((event) => event.type)).toEqual(['play-click', 'load-start']);
    });

    it('stops in unsupported with the check reason', () => {
      const { controller, setEnvironment } = setUp();
      setEnvironment({ ...DESKTOP, isOnline: false });
      controller.start();
      controller.play();
      expect(controller.getView().snapshot).toMatchObject({
        state: 'unsupported',
        reason: 'offline',
      });
    });

    it('waits in rotate until the device is held the right way', () => {
      const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
      const { controller, setEnvironment, state, events } = setUp({ game: landscape });
      setEnvironment(PHONE);
      controller.start();
      controller.play();
      expect(state()).toBe('rotate');

      const eventCount = events.length;
      controller.checkOrientation();
      expect(state()).toBe('rotate');
      expect(events).toHaveLength(eventCount);

      setEnvironment({ ...PHONE, orientation: 'LANDSCAPE' });
      controller.checkOrientation();
      expect(state()).toBe('loading');
    });

    it('checks the rest again after the rotation', () => {
      const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
      const { controller, setEnvironment, state } = setUp({ game: landscape });
      setEnvironment(PHONE);
      controller.start();
      controller.play();
      setEnvironment({ ...PHONE, orientation: 'LANDSCAPE', isOnline: false });
      controller.checkOrientation();
      expect(state()).toBe('unsupported');
    });

    it('reads the orientation only in rotate', () => {
      const { controller, state } = setUp();
      controller.start();
      controller.checkOrientation();
      expect(state()).toBe('idle');
    });
  });

  describe('the frame', () => {
    it('is ready on load for a game without the SDK', () => {
      const { controller, page, state, events } = setUp();
      playToLoading(controller, page);
      loadWithoutSdk(page);
      expect(state()).toBe('playing');
      expect(events.at(-1)?.type).toBe('ready');
    });

    it('shows the progress the game reports, and forgets it for the next frame', () => {
      const { controller, page, time } = setUp();
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(gameMessage('loading_progress', { percent: 42 }, { sessionId }), ORIGIN);
      expect(controller.getView().progress).toBe(42);

      time.advance(SAMPLE_GAME.loadingTimeoutSeconds * 1000);
      expect(controller.getView().snapshot.state).toBe('timeout');
      controller.retry();
      expect(controller.getView().snapshot.state).toBe('loading');
      expect(controller.getView().progress).toBeNull();
    });

    it('stops with game-error when the game reports a fatal error', () => {
      const { controller, page, state } = setUp();
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(gameMessage('game_ready', {}, { sessionId }), ORIGIN);
      expect(state()).toBe('playing');
      page.post(gameMessage('fatal_error', { message: 'out of memory' }, { sessionId }), ORIGIN);
      expect(controller.getView().snapshot).toMatchObject({ state: 'error', reason: 'game-error' });
    });

    it('refuses every request, so the game is never left waiting', () => {
      const { controller, page, messages } = setUp({
        game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'ADS_INTERSTITIAL', 'PROGRESS'] },
      });
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(
        gameMessage(
          'ad_request',
          { adType: 'interstitial' },
          { sessionId, requestId: 'ad-request-1' },
        ),
        ORIGIN,
      );
      page.post(
        gameMessage('progress_save', { data: '{}' }, { sessionId, requestId: 'save-request-1' }),
        ORIGIN,
      );
      page.post(
        gameMessage('progress_load', {}, { sessionId, requestId: 'load-request-1' }),
        ORIGIN,
      );
      page.post(gameMessage('game_started', {}, { sessionId }), ORIGIN);

      expect(postedTypes(page)).toEqual([
        'host_init',
        'ad_result',
        'progress_saved',
        'progress_loaded',
      ]);
      const answers = page.posted
        .slice(1)
        .map(({ message }) => parseMessage(message, 'host-to-game'));
      expect(answers.map((answer) => (answer.ok ? answer.message.payload : null))).toEqual([
        { status: 'unavailable', rewarded: false },
        { ok: false },
        { data: null },
      ]);
      expect(messages).toEqual([
        'sdk_hello',
        'ad_request',
        'progress_save',
        'progress_load',
        'game_started',
      ]);
    });

    it('answers saved progress through the page’s handlers, and refuses what they reject', async () => {
      const { controller, page } = setUp({
        game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'ADS_INTERSTITIAL', 'PROGRESS'] },
      });
      const saved: unknown[] = [];
      let failSave = false;
      controller.setCallbacks({
        onProgressSave: (data) => {
          saved.push(data);
          return failSave ? Promise.reject(new Error('offline')) : Promise.resolve(true);
        },
        onProgressLoad: () => Promise.resolve({ level: 3 }),
      });
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(
        gameMessage(
          'progress_save',
          { data: { level: 3 } },
          { sessionId, requestId: 'save-request-1' },
        ),
        ORIGIN,
      );
      page.post(
        gameMessage('progress_load', {}, { sessionId, requestId: 'load-request-1' }),
        ORIGIN,
      );
      // An ad request is still refused at once while the saves wait for their answers.
      page.post(
        gameMessage(
          'ad_request',
          { adType: 'interstitial' },
          { sessionId, requestId: 'ad-request-1' },
        ),
        ORIGIN,
      );
      expect(postedTypes(page)).toEqual(['host_init', 'ad_result']);

      await vi.waitFor(() => {
        expect(postedTypes(page)).toHaveLength(4);
      });
      failSave = true;
      page.post(
        gameMessage(
          'progress_save',
          { data: { level: 4 } },
          { sessionId, requestId: 'save-request-2' },
        ),
        ORIGIN,
      );
      await vi.waitFor(() => {
        expect(postedTypes(page)).toHaveLength(5);
      });

      expect(saved).toEqual([{ level: 3 }, { level: 4 }]);
      const answers = page.posted
        .slice(2)
        .map(({ message }) => parseMessage(message, 'host-to-game'))
        .map((answer) =>
          answer.ok
            ? [answer.message.type, answer.message.requestId, answer.message.payload]
            : null,
        );
      expect(answers).toEqual([
        ['progress_saved', 'save-request-1', { ok: true }],
        ['progress_loaded', 'load-request-1', { data: { level: 3 } }],
        ['progress_saved', 'save-request-2', { ok: false }],
      ]);
    });

    it('answers a load the page rejects with no save', async () => {
      const { controller, page } = setUp({
        game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'PROGRESS'] },
      });
      controller.setCallbacks({ onProgressLoad: () => Promise.reject(new Error('offline')) });
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(
        gameMessage('progress_load', {}, { sessionId, requestId: 'load-request-1' }),
        ORIGIN,
      );
      await vi.waitFor(() => {
        expect(postedTypes(page)).toEqual(['host_init', 'progress_loaded']);
      });
      const answer = parseMessage(page.posted[1]?.message, 'host-to-game');
      expect(answer.ok && answer.message.payload).toEqual({ data: null });
    });

    it('answers nothing to a message with a request id that is not a request', async () => {
      const { controller, page } = setUp({
        game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'PROGRESS'] },
      });
      const onProgressSave = vi.fn(() => Promise.resolve(true));
      controller.setCallbacks({ onProgressSave });
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(
        gameMessage('game_started', {}, { sessionId, requestId: 'not-a-request-1' }),
        ORIGIN,
      );
      await Promise.resolve();
      expect(postedTypes(page)).toEqual(['host_init']);
      expect(onProgressSave).not.toHaveBeenCalled();
    });

    it('drops an answer that comes after the frame was replaced', async () => {
      const { controller, page } = setUp({
        game: { ...SAMPLE_GAME, capabilities: ['LIFECYCLE', 'PROGRESS'] },
      });
      let finish: (ok: boolean) => void = () => undefined;
      controller.setCallbacks({
        onProgressSave: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      });
      const stopFollowing = playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(
        gameMessage('progress_save', { data: 1 }, { sessionId, requestId: 'save-request-1' }),
        ORIGIN,
      );
      stopFollowing();
      finish(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(postedTypes(page)).toEqual(['host_init']);
    });

    it('passes dropped messages on with the reason', () => {
      const { controller, page, dropped } = setUp();
      playToLoading(controller, page);
      page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), 'https://evil.example');
      expect(dropped).toEqual(['wrong-origin']);
    });

    it('stops following the frame on cleanup', () => {
      const { controller, page } = setUp();
      const stop = playToLoading(controller, page);
      expect(page.listenerCount()).toBe(2);
      stop();
      expect(page.listenerCount()).toBe(0);
      loadWithoutSdk(page);
      expect(controller.getView().snapshot.state).toBe('loading');
    });

    it('follows only the newest frame: a late cleanup of the old one changes nothing', () => {
      const { controller, page, state } = setUp();
      const stopOld = playToLoading(controller, page);
      // The new frame's messages arrive on the same page window; only its `load` listener is on `next`.
      const next = fakePage();
      controller.attachFrame(next.frame);
      expect(page.listenerCount()).toBe(1);
      stopOld();
      expect(page.listenerCount()).toBe(1);
      expect(next.listenerCount()).toBe(1);
      loadWithoutSdk(next);
      expect(state()).toBe('playing');
    });

    it('pauses the game while the page is hidden and resumes it when shown', () => {
      const { controller, page } = setUp();
      controller.setPageHidden(true);
      playToLoading(controller, page);
      const sessionId = handshake(page);
      page.post(gameMessage('game_ready', {}, { sessionId }), ORIGIN);
      controller.setPageHidden(true);
      controller.setPageHidden(false);
      expect(postedTypes(page)).toEqual(['host_init', 'host_pause', 'host_resume']);
      const pause = parseMessage(page.posted[1]?.message, 'host-to-game');
      expect(pause.ok && pause.message.payload).toEqual({ reason: 'visibility' });
    });

    it('replaces the frame on Restart', () => {
      const { controller, page, state } = setUp();
      playToLoading(controller, page);
      loadWithoutSdk(page);
      const playingKey = controller.getView().frameKey;
      controller.restart();
      expect(state()).toBe('loading');
      expect(controller.getView().frameKey).not.toBe(playingKey);
    });
  });

  describe('leaving the page', () => {
    it('ends the play session and stops following the frame', () => {
      const { controller, page, events } = setUp();
      playToLoading(controller, page);
      loadWithoutSdk(page);
      controller.stop();
      expect(events.at(-1)).toMatchObject({ type: 'session-end', cause: 'leave' });
      expect(page.listenerCount()).toBe(0);
      const after = fakePage();
      controller.attachFrame(after.frame);
      expect(after.listenerCount()).toBe(0);
      const before = controller.getView().snapshot;
      controller.play();
      expect(controller.getView().snapshot).toBe(before);
    });

    it('works again after a stop, as React runs effects twice in development', () => {
      const { controller, page, state } = setUp();
      controller.start();
      const firstKey = controller.getView().frameKey;
      controller.stop();
      controller.start();
      expect(controller.getView().frameKey).not.toBe(firstKey);
      controller.play();
      controller.attachFrame(page.frame);
      loadWithoutSdk(page);
      expect(state()).toBe('playing');
    });

    it('starts over from idle with a new player, for the offline Try again', () => {
      const { controller, setEnvironment, state } = setUp();
      setEnvironment({ ...DESKTOP, isOnline: false });
      controller.start();
      controller.play();
      expect(state()).toBe('unsupported');
      setEnvironment(DESKTOP);
      controller.startOver();
      expect(state()).toBe('idle');
      controller.play();
      expect(state()).toBe('loading');
    });
  });

  describe('the admin preview', () => {
    const PREVIEW_ORIGIN = 'https://preview-g7k2m9xq4.play.zappyo.games';
    const previewOf = (token: string): string =>
      `${PREVIEW_ORIGIN}/${token}/${SAMPLE_GAME.buildId}/index.html`;
    const FIRST = previewOf('first-token-abcdefgh');
    const SECOND = previewOf('second-token-abcdefgh');

    it('loads the preview address, with the sandbox and allow list of public play', () => {
      const { controller } = setUp({ previewSource: FIRST });
      expect(controller.getView().frameSpec).toEqual({
        ...buildFrameSpec(SAMPLE_GAME, PRODUCTION),
        src: FIRST,
      });
      expect(controller.getView().problem).toBeNull();
    });

    it('expects messages from the preview host, not the public game host', () => {
      const { controller, page, state, dropped } = setUp({ previewSource: FIRST });
      playToLoading(controller, page);
      page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), ORIGIN);
      expect(dropped).toEqual(['wrong-origin']);
      expect(page.posted).toHaveLength(0);

      const sessionId = handshake(page, PREVIEW_ORIGIN);
      expect(page.posted.at(-1)?.targetOrigin).toBe(PREVIEW_ORIGIN);
      page.post(gameMessage('game_ready', {}, { sessionId }), PREVIEW_ORIGIN);
      expect(state()).toBe('playing');
    });

    it('refuses an address that is not this build on its preview host', () => {
      const { controller, problems } = setUp({
        previewSource: `${ORIGIN}/first-token-abcdefgh/${SAMPLE_GAME.buildId}/index.html`,
      });
      controller.start();
      expect(controller.getView().problem).toBe('invalid-preview-source');
      expect(controller.getView().frameSpec).toBeNull();
      expect(problems).toEqual(['invalid-preview-source']);
    });

    it('has no preview for an external game', () => {
      const { controller } = setUp({ game: SAMPLE_EXTERNAL_GAME, previewSource: FIRST });
      expect(controller.getView().problem).toBe('not-hosted');
    });

    it('uses a new address at once while no game runs', () => {
      const { controller } = setUp({ previewSource: FIRST });
      controller.start();
      controller.setPreviewSource(SECOND);
      expect(controller.getView().frameSpec?.src).toBe(SECOND);
    });

    it('keeps the running game on its address and gives the next frame the new one', () => {
      const { controller, page, state } = setUp({ previewSource: FIRST });
      playToLoading(controller, page);
      loadWithoutSdk(page);
      expect(state()).toBe('playing');
      controller.setPreviewSource(SECOND);
      expect(controller.getView().frameSpec?.src).toBe(FIRST);
      expect(page.listenerCount()).toBeGreaterThan(0);

      controller.restart();
      expect(controller.getView().frameSpec?.src).toBe(SECOND);
    });

    it('turns a refused new address into a problem and stops following the frame', () => {
      const { controller, page, problems } = setUp({ previewSource: FIRST });
      playToLoading(controller, page);
      loadWithoutSdk(page);
      controller.setPreviewSource('https://example.com/');
      expect(controller.getView().problem).toBe('invalid-preview-source');
      expect(controller.getView().frameSpec).toBeNull();
      expect(page.listenerCount()).toBe(0);
      expect(problems).toEqual(['invalid-preview-source']);
      controller.setPreviewSource(SECOND);
      expect(controller.getView().problem).toBe('invalid-preview-source');
    });
  });

  it('loads an external game in a frame of its own site', () => {
    const { controller } = setUp({ game: SAMPLE_EXTERNAL_GAME });
    expect(controller.getView().frameSpec?.src).toBe(SAMPLE_EXTERNAL_GAME.externalUrl);
  });
});
