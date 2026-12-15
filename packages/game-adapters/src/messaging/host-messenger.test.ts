import {
  parseMessage,
  PROTOCOL_VERSION,
  SDK_CAPABILITIES as SDK_LIST,
  type SdkCapability,
  type ZappyoMessage,
} from '@zappyo/game-sdk';
import { SDK_CAPABILITIES as VALIDATION_LIST } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  createHostMessenger,
  createSessionId,
  MAX_OPEN_REQUESTS,
  REFUSED_ANSWERS,
  type GameWindow,
  type HostDropReason,
  type HostMessengerOptions,
  type HostWindow,
  type MessageEventLike,
} from './host-messenger.js';

const ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';
const SESSION = 'session_0123456789';

/** A fake page window that delivers `message` events to its listeners. */
function fakeHost() {
  const listeners = new Set<(event: MessageEventLike) => void>();
  const host: HostWindow = {
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  return { host, listeners };
}

/** A fake game frame window that records what is posted to it. */
function fakeGame() {
  const posted: Array<{ message: unknown; targetOrigin: string }> = [];
  const game: GameWindow = {
    postMessage: (message, targetOrigin) => posted.push({ message, targetOrigin }),
  };
  return { game, posted };
}

function setUp(overrides: Partial<HostMessengerOptions> = {}) {
  const { host, listeners } = fakeHost();
  const { game, posted } = fakeGame();
  const received: ZappyoMessage[] = [];
  const dropped: HostDropReason[] = [];
  let time = 0;
  const messenger = createHostMessenger({
    host,
    gameWindow: () => game,
    gameOrigin: ORIGIN,
    capabilities: ['LIFECYCLE', 'ADS_REWARDED', 'PROGRESS'],
    sessionId: SESSION,
    now: () => time,
    onMessage: (message) => received.push(message),
    onDrop: (reason) => dropped.push(reason),
    ...overrides,
  });
  /** Delivers `data` as if posted by `source` from `origin`; the game frame from the game origin by default. */
  function deliver(data: unknown, from: { origin?: string; source?: unknown } = {}) {
    const event = {
      origin: from.origin ?? ORIGIN,
      source: 'source' in from ? from.source : game,
      data,
    };
    for (const listener of listeners) {
      listener(event);
    }
  }
  return {
    messenger,
    deliver,
    received,
    dropped,
    posted,
    listeners,
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}

/** A raw message as the game would post it. */
function fromGame(type: string, payload: object = {}, ids: object = { sessionId: SESSION }) {
  return { channel: 'zappyo', version: 1, direction: 'game-to-host', type, ...ids, payload };
}

const adRequest = (requestId: string, adType = 'rewarded') =>
  fromGame('ad_request', { adType }, { sessionId: SESSION, requestId });

/** The last message posted to the game, checked with the game's own parser. */
function lastPosted(posted: ReturnType<typeof fakeGame>['posted']) {
  const last = posted.at(-1);
  expect(last?.targetOrigin).toBe(ORIGIN);
  const parsed = parseMessage(last?.message, 'host-to-game');
  if (!parsed.ok) {
    throw new Error(`the host sent a message the game would drop: ${parsed.reason}`);
  }
  return parsed.message;
}

describe('createHostMessenger', () => {
  it('passes a message that meets every check to the player', () => {
    const { deliver, received, dropped } = setUp();
    deliver(fromGame('loading_progress', { percent: 40 }));
    expect(received).toEqual([fromGame('loading_progress', { percent: 40 })]);
    expect(dropped).toEqual([]);
  });

  describe('drops a message', () => {
    it('1. from another origin', () => {
      const { deliver, received, dropped } = setUp();
      deliver(fromGame('game_ready'), { origin: 'https://evil.example' });
      deliver(fromGame('game_ready'), { origin: 'https://g7k2m9xq4.play.zappyo.games:444' });
      deliver(fromGame('game_ready'), { origin: 'http://g7k2m9xq4.play.zappyo.games' });
      expect(received).toEqual([]);
      expect(dropped).toEqual(['wrong-origin', 'wrong-origin', 'wrong-origin']);
    });

    it('2. from another window, even on the game origin, or before the frame has a window', () => {
      const other = setUp();
      other.deliver(fromGame('game_ready'), { source: fakeGame().game });
      other.deliver(fromGame('game_ready'), { source: null });
      expect(other.dropped).toEqual(['wrong-source', 'wrong-source']);

      const noFrame = setUp({ gameWindow: () => null });
      noFrame.deliver(fromGame('game_ready'), { source: null });
      expect(noFrame.dropped).toEqual(['wrong-source']);
      expect([...other.received, ...noFrame.received]).toEqual([]);
    });

    it('3. that is not a Zappyo message or has a bad envelope', () => {
      const { deliver, received, dropped } = setUp();
      deliver('hello');
      deliver({ ...fromGame('game_ready'), channel: 'other' });
      deliver({ ...fromGame('game_ready'), sessionId: '<script>' });
      deliver({ ...fromGame('game_ready'), direction: 'host-to-game' });
      deliver(fromGame('host_init', { capabilities: [], protocolVersion: 1 }));
      deliver(fromGame('fly_away'));
      expect(received).toEqual([]);
      expect(dropped).toEqual([
        'not-zappyo',
        'not-zappyo',
        'bad-envelope',
        'wrong-direction',
        'wrong-direction',
        'unknown-type',
      ]);
    });

    it('4. in a version the host does not speak', () => {
      const { deliver, received, dropped } = setUp();
      deliver({ ...fromGame('game_ready'), version: PROTOCOL_VERSION + 1 });
      expect(received).toEqual([]);
      expect(dropped).toEqual(['unsupported-version']);
    });

    it('5. from another play session, or with none', () => {
      const { deliver, received, dropped } = setUp();
      deliver(fromGame('game_ready', {}, { sessionId: 'session_from_before' }));
      deliver(fromGame('game_ready', {}, {}));
      expect(received).toEqual([]);
      expect(dropped).toEqual(['wrong-session', 'missing-session-id']);
    });

    it('6. whose payload does not fit its type', () => {
      const { deliver, received, dropped } = setUp();
      deliver(fromGame('loading_progress', { percent: 250 }));
      deliver(fromGame('ad_request', {}, { sessionId: SESSION }));
      expect(received).toEqual([]);
      expect(dropped).toEqual(['bad-payload', 'missing-request-id']);
    });

    it('7. that needs a capability the game does not have, answering a request as refused', () => {
      const { deliver, received, dropped, posted } = setUp({ capabilities: ['ADS_INTERSTITIAL'] });
      deliver(adRequest('request_ad_1'));
      expect(lastPosted(posted)).toEqual({
        channel: 'zappyo',
        version: 1,
        direction: 'host-to-game',
        type: 'ad_result',
        sessionId: SESSION,
        requestId: 'request_ad_1',
        payload: { status: 'unavailable', rewarded: false },
      });
      deliver(
        fromGame('progress_save', { data: 1 }, { sessionId: SESSION, requestId: 'request_s_1' }),
      );
      expect(lastPosted(posted)).toMatchObject({ type: 'progress_saved', payload: { ok: false } });
      deliver(fromGame('progress_load', {}, { sessionId: SESSION, requestId: 'request_l_1' }));
      expect(lastPosted(posted)).toMatchObject({
        type: 'progress_loaded',
        payload: { data: null },
      });
      expect(received).toEqual([]);
      expect(dropped).toEqual(['missing-capability', 'missing-capability', 'missing-capability']);
    });

    it('8. over its type’s rate limit, until the window has passed', () => {
      const { deliver, received, dropped, advance } = setUp();
      for (let count = 0; count < 21; count += 1) {
        deliver(fromGame('loading_progress', { percent: count }));
      }
      expect(received).toHaveLength(20);
      expect(dropped).toEqual(['rate-limited']);
      // Other types have their own limits.
      deliver(fromGame('game_ready'));
      expect(received).toHaveLength(21);
      advance(1_000);
      deliver(fromGame('loading_progress', { percent: 99 }));
      expect(received).toHaveLength(22);
    });

    it('over the limit before the capability check, so refusals cannot be drawn without end', () => {
      const { deliver, posted, dropped } = setUp({ capabilities: [] });
      for (let count = 0; count < 7; count += 1) {
        deliver(adRequest(`request_ad_${count}`));
      }
      expect(posted).toHaveLength(6);
      expect(dropped.at(-1)).toBe('rate-limited');
    });
  });

  it('accepts lifecycle messages without any capability', () => {
    const { deliver, received } = setUp({ capabilities: [] });
    for (const type of ['game_ready', 'game_started', 'game_paused', 'game_resumed', 'game_over']) {
      deliver(fromGame(type));
    }
    expect(received.map((message) => message.type)).toHaveLength(5);
  });

  describe('the handshake', () => {
    it('answers sdk_hello, sent before any session, with host_init and passes it on', () => {
      const { deliver, received, posted } = setUp();
      deliver(fromGame('sdk_hello', { sdkVersion: '1.0.0' }, {}));
      expect(lastPosted(posted)).toEqual({
        channel: 'zappyo',
        version: PROTOCOL_VERSION,
        direction: 'host-to-game',
        type: 'host_init',
        sessionId: SESSION,
        payload: {
          capabilities: ['LIFECYCLE', 'ADS_REWARDED', 'PROGRESS'],
          protocolVersion: PROTOCOL_VERSION,
        },
      });
      expect(received.map((message) => message.type)).toEqual(['sdk_hello']);
    });

    it('also answers a hello that carries an old session id', () => {
      const { deliver, posted } = setUp();
      deliver(fromGame('sdk_hello', { sdkVersion: '1.2.0' }, { sessionId: 'session_from_before' }));
      expect(lastPosted(posted)).toMatchObject({ type: 'host_init', sessionId: SESSION });
    });

    it('then accepts the game’s messages in that session', () => {
      const { deliver, received } = setUp();
      deliver(fromGame('sdk_hello', { sdkVersion: '1.0.0' }, {}));
      deliver(fromGame('loading_progress', { percent: 100 }));
      deliver(fromGame('game_ready'));
      expect(received.map((message) => message.type)).toEqual([
        'sdk_hello',
        'loading_progress',
        'game_ready',
      ]);
    });
  });

  describe('requests and answers', () => {
    it('answers an open request once, with its request id', () => {
      const { messenger, deliver, received, posted } = setUp();
      deliver(adRequest('request_ad_1'));
      expect(received).toHaveLength(1);
      expect(
        messenger.answer('ad_request', 'request_ad_1', { status: 'shown', rewarded: true }),
      ).toBe(true);
      expect(lastPosted(posted)).toMatchObject({
        type: 'ad_result',
        requestId: 'request_ad_1',
        payload: { status: 'shown', rewarded: true },
      });
      expect(
        messenger.answer('ad_request', 'request_ad_1', { status: 'shown', rewarded: true }),
      ).toBe(false);
      expect(posted).toHaveLength(1);
    });

    it('refuses to answer an unknown request, or with the wrong type', () => {
      const { messenger, deliver, posted } = setUp();
      deliver(fromGame('progress_load', {}, { sessionId: SESSION, requestId: 'request_l_1' }));
      expect(messenger.answer('progress_save', 'request_l_1', { ok: true })).toBe(false);
      expect(messenger.answer('progress_load', 'request_other', { data: null })).toBe(false);
      expect(messenger.answer('progress_load', 'toString', { data: null })).toBe(false);
      expect(posted).toEqual([]);
      expect(messenger.answer('progress_load', 'request_l_1', { data: { level: 2 } })).toBe(true);
    });

    it('drops a second request with an open id, and takes the id again once answered', () => {
      const { messenger, deliver, received, dropped } = setUp();
      deliver(adRequest('request_ad_1'));
      deliver(adRequest('request_ad_1'));
      expect(dropped).toEqual(['duplicate-request']);
      messenger.answer('ad_request', 'request_ad_1', { status: 'skipped', rewarded: false });
      deliver(adRequest('request_ad_1'));
      expect(received).toHaveLength(2);
    });

    it(`keeps at most ${MAX_OPEN_REQUESTS} requests open`, () => {
      const { messenger, deliver, received, dropped } = setUp();
      for (let count = 0; count < 6; count += 1) {
        deliver(adRequest(`request_ad_${count}`));
      }
      for (let count = 0; count < 3; count += 1) {
        deliver(
          fromGame('progress_load', {}, { sessionId: SESSION, requestId: `request_l_${count}` }),
        );
      }
      expect(received).toHaveLength(MAX_OPEN_REQUESTS);
      expect(dropped).toEqual(['too-many-requests']);
      messenger.answer('ad_request', 'request_ad_0', { status: 'shown', rewarded: true });
      deliver(fromGame('progress_load', {}, { sessionId: SESSION, requestId: 'request_l_9' }));
      expect(received).toHaveLength(MAX_OPEN_REQUESTS + 1);
    });

    it('does not treat a request id on another type as a request', () => {
      const { messenger, deliver, received } = setUp();
      deliver(
        fromGame('game_over', { score: 10 }, { sessionId: SESSION, requestId: 'request_x_1' }),
      );
      expect(received).toHaveLength(1);
      expect(messenger.answer('ad_request', 'request_x_1', REFUSED_ANSWERS.ad_request)).toBe(false);
    });

    it('refuses every open request at once, and only once', () => {
      const { messenger, deliver, posted } = setUp();
      deliver(adRequest('request_ad_1'));
      deliver(fromGame('progress_load', {}, { sessionId: SESSION, requestId: 'request_l_1' }));
      messenger.refuseOpenRequests();
      expect(posted).toHaveLength(2);
      const answers = posted.map(({ message }) => parseMessage(message, 'host-to-game'));
      expect(answers.map((answer) => answer.ok && answer.message)).toEqual([
        expect.objectContaining({
          type: 'ad_result',
          requestId: 'request_ad_1',
          payload: REFUSED_ANSWERS.ad_request,
        }),
        expect.objectContaining({
          type: 'progress_loaded',
          requestId: 'request_l_1',
          payload: REFUSED_ANSWERS.progress_load,
        }),
      ]);
      messenger.refuseOpenRequests();
      expect(posted).toHaveLength(2);
      expect(messenger.answer('ad_request', 'request_ad_1', REFUSED_ANSWERS.ad_request)).toBe(
        false,
      );
    });

    it('refuses one open request of the right type, once', () => {
      const { messenger, deliver, posted } = setUp();
      deliver(adRequest('request_ad_1'));
      deliver(fromGame('progress_load', {}, { sessionId: SESSION, requestId: 'request_l_1' }));
      expect(messenger.refuse('progress_save', 'request_l_1')).toBe(false);
      expect(messenger.refuse('progress_load', 'request_l_1')).toBe(true);
      expect(messenger.refuse('progress_load', 'request_l_1')).toBe(false);
      expect(posted).toHaveLength(1);
      const answer = parseMessage(posted[0]?.message, 'host-to-game');
      expect(answer.ok && answer.message).toEqual(
        expect.objectContaining({
          type: 'progress_loaded',
          requestId: 'request_l_1',
          payload: REFUSED_ANSWERS.progress_load,
        }),
      );
      // The other request is still open.
      expect(messenger.answer('ad_request', 'request_ad_1', REFUSED_ANSWERS.ad_request)).toBe(true);
    });

    it('keeps a request open to refuse later while the frame has no window', () => {
      let hasWindow = true;
      const { game, posted } = fakeGame();
      const { messenger, deliver } = setUp({ gameWindow: () => (hasWindow ? game : null) });
      deliver(adRequest('request_ad_1'), { source: game });
      hasWindow = false;
      expect(messenger.refuse('ad_request', 'request_ad_1')).toBe(false);
      hasWindow = true;
      expect(messenger.refuse('ad_request', 'request_ad_1')).toBe(true);
      expect(posted).toHaveLength(1);
    });

    it('keeps requests open to refuse later while the frame has no window', () => {
      let hasWindow = true;
      const { game, posted } = fakeGame();
      const { messenger, deliver } = setUp({ gameWindow: () => (hasWindow ? game : null) });
      deliver(adRequest('request_ad_1'), { source: game });
      hasWindow = false;
      messenger.refuseOpenRequests();
      expect(posted).toEqual([]);
      hasWindow = true;
      messenger.refuseOpenRequests();
      expect(posted).toHaveLength(1);
    });

    it('keeps a request open when the frame has no window to answer', () => {
      let hasWindow = true;
      const { game } = fakeGame();
      const { messenger, deliver } = setUp({ gameWindow: () => (hasWindow ? game : null) });
      deliver(adRequest('request_ad_1'), { source: game });
      hasWindow = false;
      expect(messenger.answer('ad_request', 'request_ad_1', REFUSED_ANSWERS.ad_request)).toBe(
        false,
      );
      hasWindow = true;
      expect(messenger.answer('ad_request', 'request_ad_1', REFUSED_ANSWERS.ad_request)).toBe(true);
    });
  });

  describe('sending', () => {
    it('sends pause, resume and mute in the session, to the exact game origin', () => {
      const { messenger, posted } = setUp();
      expect(messenger.send('host_pause', { reason: 'visibility' })).toBe(true);
      expect(lastPosted(posted)).toMatchObject({ type: 'host_pause', sessionId: SESSION });
      messenger.send('host_resume', { reason: 'visibility' });
      messenger.send('host_mute', { muted: true });
      expect(posted.map((post) => post.targetOrigin)).toEqual([ORIGIN, ORIGIN, ORIGIN]);
    });

    it('never posts to "*" or any other target, in a whole session', () => {
      const { messenger, deliver, posted } = setUp({ capabilities: ['ADS_INTERSTITIAL'] });
      deliver(fromGame('sdk_hello', { sdkVersion: '1.0.0' }, {}));
      deliver(adRequest('request_ad_1'));
      deliver(adRequest('request_ad_2', 'interstitial'));
      messenger.answer('ad_request', 'request_ad_2', { status: 'shown', rewarded: false });
      messenger.send('host_mute', { muted: false });
      expect(posted).toHaveLength(4);
      expect(new Set(posted.map((post) => post.targetOrigin))).toEqual(new Set([ORIGIN]));
    });

    it('sends nothing when the frame has no window', () => {
      const { messenger } = setUp({ gameWindow: () => null });
      expect(messenger.send('host_pause', { reason: 'user' })).toBe(false);
    });

    it('refuses to send a message the game would drop', () => {
      const { messenger, posted } = setUp();
      const forged: unknown = { reason: 'because' };
      expect(() => {
        Reflect.apply(messenger.send, undefined, ['host_pause', forged]);
      }).toThrow();
      expect(posted).toEqual([]);
    });
  });

  it('stops listening, answering and sending once disposed', () => {
    const { messenger, deliver, received, posted, listeners } = setUp();
    deliver(adRequest('request_ad_1'));
    messenger.dispose();
    expect(listeners.size).toBe(0);
    deliver(fromGame('game_ready'));
    expect(received).toHaveLength(1);
    expect(messenger.answer('ad_request', 'request_ad_1', REFUSED_ANSWERS.ad_request)).toBe(false);
    expect(messenger.send('host_mute', { muted: true })).toBe(false);
    expect(posted).toEqual([]);
  });

  it('works without a drop listener', () => {
    const { host, listeners } = fakeHost();
    const received: ZappyoMessage[] = [];
    createHostMessenger({
      host,
      gameWindow: () => null,
      gameOrigin: ORIGIN,
      capabilities: [],
      onMessage: (message) => received.push(message),
    });
    for (const listener of listeners) {
      listener({ origin: 'https://evil.example', source: null, data: fromGame('game_ready') });
    }
    expect(received).toEqual([]);
  });

  it('uses the real clock and a new random session id by default', () => {
    const { host, listeners } = fakeHost();
    const { game } = fakeGame();
    const received: ZappyoMessage[] = [];
    const messenger = createHostMessenger({
      host,
      gameWindow: () => game,
      gameOrigin: ORIGIN,
      capabilities: [],
      onMessage: (message) => received.push(message),
    });
    expect(messenger.sessionId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const ready = fromGame('game_ready', {}, { sessionId: messenger.sessionId });
    for (const listener of listeners) {
      listener({ origin: ORIGIN, source: game, data: ready });
    }
    expect(received).toEqual([ready]);
  });

  it('takes other rate limits', () => {
    const { deliver, received, dropped } = setUp({
      rateLimits: { game_over: { count: 1, perMilliseconds: 60_000 } },
    });
    deliver(fromGame('game_over'));
    deliver(fromGame('game_over'));
    deliver(fromGame('game_ready'));
    expect(received).toHaveLength(1);
    expect(dropped).toEqual(['rate-limited', 'rate-limited']);
  });

  it.each([
    '*',
    'null',
    '',
    'play.zappyo.games',
    'https://g7k2m9xq4.play.zappyo.games/',
    'https://g7k2m9xq4.play.zappyo.games/index.html',
    'ftp://g7k2m9xq4.play.zappyo.games',
    'javascript:alert(1)',
  ])('refuses the game origin %j', (gameOrigin) => {
    expect(() => setUp({ gameOrigin })).toThrow(TypeError);
  });

  it.each(['short', 'x'.repeat(65), 'has space here', 'session<id>'])(
    'refuses the session id %j',
    (sessionId) => {
      expect(() => setUp({ sessionId })).toThrow(TypeError);
    },
  );

  it('takes a local http origin with a port', () => {
    expect(() => setUp({ gameOrigin: 'http://g7k2m9xq4.games.localhost:8080' })).not.toThrow();
  });
});

describe('createSessionId', () => {
  it('makes 22-character ids from the whole alphabet, different every time', () => {
    const ids = Array.from({ length: 200 }, () => createSessionId());
    expect(new Set(ids).size).toBe(200);
    for (const id of ids) {
      expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
    const characters = new Set(ids.join(''));
    expect(characters.size).toBeGreaterThan(60);
  });
});

describe('the capability lists', () => {
  it('are the same in the SDK and in the runtime configuration', () => {
    const sdk: readonly SdkCapability[] = SDK_LIST;
    expect([...sdk].sort()).toEqual([...VALIDATION_LIST].sort());
  });
});

/** Type check only: a real window and an iframe's window fit the messenger's interfaces. */
export function fitsRealBrowser(page: Window, frame: HTMLIFrameElement): unknown[] {
  const host: HostWindow = page;
  const game: GameWindow | null = frame.contentWindow;
  return [host, game];
}
