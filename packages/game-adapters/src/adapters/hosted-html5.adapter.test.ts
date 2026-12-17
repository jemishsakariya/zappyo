import { parseMessage } from '@zappyo/game-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BrowserEnvironment } from '../checks/environment.js';
import { buildFrameSpec, type FrameSpec } from '../frame/frame-builder.js';
import type { HostDropReason } from '../messaging/host-messenger.js';
import type { ReadySignal } from '../player/player-machine.js';
import type { AdapterCallbacks, AttachContext, PlayableGame } from '../types.js';
import {
  fakePage,
  gameMessage,
  PRODUCTION,
  SAMPLE_EXTERNAL_GAME,
  SAMPLE_GAME,
} from './adapter.test-helpers.js';
import {
  attachFrame,
  buildHostedFrame,
  hostedHtml5Adapter,
  SDK_HELLO_GRACE_MS,
} from './hosted-html5.adapter.js';

const SPEC: FrameSpec = buildFrameSpec(SAMPLE_GAME, PRODUCTION);
const ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';

const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};

/** Attaches the adapter to a fake page and records everything it reports. */
function setUp(context: Partial<AttachContext> = {}, game: PlayableGame = SAMPLE_GAME) {
  const page = fakePage();
  const reported: string[] = [];
  const signals: ReadySignal[] = [];
  const dropped: HostDropReason[] = [];
  const callbacks: AdapterCallbacks = {
    onProgress: (percent) => reported.push(`progress ${percent}`),
    onReady: (signal) => {
      reported.push('ready');
      signals.push(signal);
    },
    onFatalError: (message) => reported.push(`fatal ${message}`),
    onMessage: (message) => reported.push(message.type),
    onDrop: (reason) => dropped.push(reason),
  };
  const handle = hostedHtml5Adapter.attach(
    { game, frame: page.frame, frameSpec: SPEC, host: page.host, ...context },
    callbacks,
  );
  const sessionId = handle.messenger.sessionId;
  return {
    ...page,
    handle,
    reported,
    signals,
    dropped,
    /** Sends a message from the game with the right origin and the current session. */
    send: (data: unknown) => page.post(data, ORIGIN),
    hello: () => page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), ORIGIN),
    ready: () => page.post(gameMessage('game_ready', {}, { sessionId }), ORIGIN),
    progress: (percent: number) =>
      page.post(gameMessage('loading_progress', { percent }, { sessionId }), ORIGIN),
    fatal: (message: string) =>
      page.post(gameMessage('fatal_error', { message }, { sessionId }), ORIGIN),
  };
}

describe('hostedHtml5Adapter', () => {
  it.each(['HTML5', 'PHASER', 'CONSTRUCT', 'GODOT', 'PLAYCANVAS', 'THREEJS'] as const)(
    'handles an uploaded %s build',
    (engine) => {
      expect(hostedHtml5Adapter.canHandle({ ...SAMPLE_GAME, engine })).toBe(true);
      expect(
        hostedHtml5Adapter.canHandle({
          ...SAMPLE_GAME,
          engine,
          integrationMethod: 'FOLDER_UPLOAD',
        }),
      ).toBe(true);
    },
  );

  it('leaves Unity, external and custom games to their own adapters', () => {
    expect(hostedHtml5Adapter.canHandle({ ...SAMPLE_GAME, engine: 'UNITY_WEBGL' })).toBe(false);
    expect(hostedHtml5Adapter.canHandle(SAMPLE_EXTERNAL_GAME)).toBe(false);
    expect(hostedHtml5Adapter.canHandle({ ...SAMPLE_GAME, integrationMethod: 'CUSTOM' })).toBe(
      false,
    );
  });

  it('runs the shared checks', () => {
    expect(hostedHtml5Adapter.checkSupport(SAMPLE_GAME, DESKTOP)).toEqual({ outcome: 'pass' });
    expect(
      hostedHtml5Adapter.checkSupport({ ...SAMPLE_GAME, supportedDevices: ['PHONE'] }, DESKTOP),
    ).toEqual({ outcome: 'unsupported', reason: 'device-not-supported' });
  });

  it('builds the frame with the frame builder', () => {
    expect(hostedHtml5Adapter.buildFrame).toBe(buildHostedFrame);
    expect(buildHostedFrame(SAMPLE_GAME, PRODUCTION)).toEqual(SPEC);
  });

  it('refuses to build a frame for an external game', () => {
    expect(() => buildHostedFrame(SAMPLE_EXTERNAL_GAME, PRODUCTION)).toThrow(
      expect.objectContaining({ name: 'FrameBuildError', code: 'not-hosted' }),
    );
  });

  it('gives no warnings, even for a large build on a phone', () => {
    expect(
      hostedHtml5Adapter.warnings(
        { ...SAMPLE_GAME, minMemoryMb: 4_000 },
        { ...DESKTOP, deviceType: 'PHONE' },
      ),
    ).toEqual([]);
  });

  it('is the shared attach function', () => {
    expect(hostedHtml5Adapter.attach).toBe(attachFrame);
  });
});

describe('attachFrame', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('a game without the SDK', () => {
    it('is ready once, a short wait for a late hello after the frame loads', () => {
      const page = setUp();
      page.load();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS - 1);
      expect(page.reported).toEqual([]);
      page.load();
      vi.advanceTimersByTime(1);
      expect(page.reported).toEqual(['ready']);
      page.load();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
      expect(page.reported).toEqual(['ready']);
      // Only the frame's load said so: analytics counts it apart from a game that said it was ready.
      expect(page.signals).toEqual(['frame-load']);
    });
  });

  describe('a game with the SDK', () => {
    it('is ready on game_ready, not when the frame loads', () => {
      const page = setUp();
      page.hello();
      page.load();
      expect(page.reported).toEqual(['sdk_hello']);
      page.ready();
      page.ready();
      expect(page.reported).toEqual(['sdk_hello', 'ready', 'game_ready', 'game_ready']);
      expect(page.signals).toEqual(['sdk-ready']);
    });

    it('is ready on game_ready before the frame loads, and not again at load', () => {
      const page = setUp();
      page.hello();
      page.ready();
      page.load();
      expect(page.reported).toEqual(['sdk_hello', 'ready', 'game_ready']);
    });

    it('waits for game_ready when its hello arrives just after the frame loaded', () => {
      // WebKit delivers a hello sent before `load` a few milliseconds after it.
      const page = setUp();
      page.load();
      vi.advanceTimersByTime(5);
      page.hello();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS * 10);
      expect(page.reported).toEqual(['sdk_hello']);
      page.ready();
      expect(page.reported).toEqual(['sdk_hello', 'ready', 'game_ready']);
    });

    it('is ready without it when its hello comes only after the wait', () => {
      const page = setUp();
      page.load();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
      page.hello();
      page.ready();
      expect(page.reported).toEqual(['ready', 'sdk_hello', 'game_ready']);
      expect(page.signals).toEqual(['frame-load']);
    });

    it('answers the hello with host_init to the exact game origin', () => {
      const page = setUp();
      page.hello();
      expect(page.posted.map((entry) => entry.targetOrigin)).toEqual([ORIGIN]);
      const answer = parseMessage(page.posted[0]?.message, 'host-to-game');
      expect(answer).toEqual({
        ok: true,
        message: {
          channel: 'zappyo',
          version: 1,
          direction: 'host-to-game',
          type: 'host_init',
          sessionId: page.handle.messenger.sessionId,
          payload: { capabilities: ['LIFECYCLE'], protocolVersion: 1 },
        },
      });
    });

    it('reports loading progress until the game is ready, then stops', () => {
      const page = setUp();
      page.hello();
      page.progress(40);
      page.ready();
      page.progress(90);
      expect(page.reported).toEqual([
        'sdk_hello',
        'progress 40',
        'loading_progress',
        'ready',
        'game_ready',
        'loading_progress',
      ]);
    });

    it('reports a fatal error while loading and while playing', () => {
      const page = setUp();
      page.hello();
      page.fatal('out of memory');
      page.ready();
      page.fatal('lost the canvas');
      expect(page.reported).toEqual([
        'sdk_hello',
        'fatal out of memory',
        'fatal_error',
        'ready',
        'game_ready',
        'fatal lost the canvas',
        'fatal_error',
      ]);
    });
  });

  describe('messages', () => {
    it('expects messages from the origin of the frame source', () => {
      const local = buildFrameSpec(SAMPLE_GAME, {
        gameDomain: 'games.localhost:8080',
        protocol: 'http',
        siteOrigin: 'http://localhost:3000',
      });
      const page = setUp({ frameSpec: local });
      page.post(
        gameMessage('sdk_hello', { sdkVersion: '1.0.0' }),
        'http://g7k2m9xq4.games.localhost:8080',
      );
      expect(page.reported).toEqual(['sdk_hello']);
      expect(page.posted.map((entry) => entry.targetOrigin)).toEqual([
        'http://g7k2m9xq4.games.localhost:8080',
      ]);
      page.post(gameMessage('sdk_hello', { sdkVersion: '1.0.0' }), ORIGIN);
      expect(page.dropped).toEqual(['wrong-origin']);
    });

    it('reports dropped messages and nothing else', () => {
      const page = setUp();
      page.send(gameMessage('game_ready', {}, { sessionId: 'another_session_id' }));
      page.send({ channel: 'someone-else' });
      expect(page.dropped).toEqual(['wrong-session', 'not-zappyo']);
      expect(page.reported).toEqual([]);
    });

    it('works without a drop listener', () => {
      const page = fakePage();
      const ready: string[] = [];
      hostedHtml5Adapter.attach(
        { game: SAMPLE_GAME, frame: page.frame, frameSpec: SPEC, host: page.host },
        {
          onProgress: () => undefined,
          onReady: () => ready.push('ready'),
          onFatalError: () => undefined,
          onMessage: () => undefined,
        },
      );
      page.post({ channel: 'someone-else' }, ORIGIN);
      page.load();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
      expect(ready).toEqual(['ready']);
    });

    it('counts the rate limit on the given clock', () => {
      let time = 0;
      const page = setUp({ now: () => time });
      for (let hello = 0; hello < 4; hello += 1) {
        page.hello();
      }
      expect(page.dropped).toEqual(['rate-limited']);
      time = 60_000;
      page.hello();
      expect(page.dropped).toEqual(['rate-limited']);
    });

    it('passes the game capabilities to the messenger', () => {
      const page = setUp({}, { ...SAMPLE_GAME, capabilities: ['ADS_REWARDED'] });
      const sessionId = page.handle.messenger.sessionId;
      page.send(
        gameMessage('ad_request', { adType: 'rewarded' }, { sessionId, requestId: 'request_01' }),
      );
      page.send(
        gameMessage(
          'ad_request',
          { adType: 'interstitial' },
          { sessionId, requestId: 'request_02' },
        ),
      );
      expect(page.dropped).toEqual(['missing-capability']);
      expect(page.reported).toEqual(['ad_request']);
    });
  });

  describe('detach', () => {
    it('stops listening to the frame and the page', () => {
      const page = setUp();
      expect(page.listenerCount()).toBe(2);
      page.handle.detach();
      expect(page.listenerCount()).toBe(0);
      page.load();
      page.hello();
      expect(page.reported).toEqual([]);
      expect(page.handle.messenger.send('host_mute', { muted: true })).toBe(false);
    });

    it('cancels the wait for a late hello', () => {
      const page = setUp();
      page.load();
      page.handle.detach();
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
      expect(page.reported).toEqual([]);
    });
  });
});
