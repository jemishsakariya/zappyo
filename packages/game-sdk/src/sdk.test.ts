import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createMessage,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_PROGRESS_BYTES,
  parseMessage,
  SDK_CAPABILITIES,
  type MessagePayload,
  type MessageType,
  type ZappyoMessage,
} from './messages.js';
import {
  AD_TIMEOUT_MS,
  createGameSdk,
  HANDSHAKE_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  SDK_VERSION,
  type GameSdkOptions,
  type SdkMessageEvent,
  type SdkWindow,
} from './sdk.js';

const HOST_ORIGIN = 'https://zappyo.com';
const SESSION = 'session_0123456789';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Lets the SDK's promise chains run. */
async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

interface Sent {
  readonly message: ZappyoMessage;
  readonly targetOrigin: string;
}

/** A game window inside a host page, both fake: the test plays the host. */
function setUp(options: Omit<GameSdkOptions, 'window'> = {}) {
  const listeners = new Set<(event: SdkMessageEvent) => void>();
  const sent: Sent[] = [];
  const host = {
    postMessage: (data: unknown, targetOrigin: string): void => {
      const parsed = parseMessage(data, 'game-to-host');
      if (!parsed.ok) {
        throw new Error(`The SDK sent a message the host drops: ${parsed.reason}`);
      }
      sent.push({ message: parsed.message, targetOrigin });
    },
  };
  const game: SdkWindow = {
    parent: host,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };
  const sdk = createGameSdk({ window: game, ...options });

  /** Delivers a message to the game, from the host unless `from` says otherwise. */
  const deliver = (data: unknown, from: { origin?: string; source?: unknown } = {}): void => {
    const event = { origin: from.origin ?? HOST_ORIGIN, source: from.source ?? host, data };
    listeners.forEach((listener) => listener(event));
  };
  /** Sends from the host, in this play session unless `ids` names another. */
  const fromHost = <Type extends MessageType>(
    type: Type,
    payload: MessagePayload<Type>,
    ids: { sessionId?: string; requestId?: string | undefined } = {},
  ): void => {
    const { sessionId = SESSION, requestId } = ids;
    deliver(
      createMessage(
        type,
        payload,
        requestId === undefined ? { sessionId } : { sessionId, requestId },
      ),
    );
  };
  /** Answers the hello the way the host does. */
  const answerHello = (capabilities: readonly string[] = SDK_CAPABILITIES): void => {
    fromHost('host_init', { capabilities: [...capabilities], protocolVersion: 1 });
  };
  /** Initialises and answers the hello. */
  const connect = async (capabilities?: readonly string[]) => {
    const ready = sdk.initialize();
    answerHello(capabilities);
    return ready;
  };
  const sentTypes = (): string[] => sent.map(({ message }) => message.type);
  /** The last message the SDK sent; fails when it sent none. */
  const last = (): ZappyoMessage => {
    const message = sent.at(-1)?.message;
    if (message === undefined) {
      throw new Error('Nothing was sent.');
    }
    return message;
  };
  /** The request id of the last message the SDK sent; fails when it has none. */
  const lastRequestId = (): string => {
    const { requestId } = last();
    if (requestId === undefined) {
      throw new Error('The last message is not a request.');
    }
    return requestId;
  };
  return {
    sdk,
    game,
    host,
    sent,
    listeners,
    deliver,
    fromHost,
    answerHello,
    connect,
    sentTypes,
    last,
    lastRequestId,
  };
}

describe('the handshake', () => {
  it('says hello to the parent and resolves with the capabilities the host gives', async () => {
    const page = setUp();
    const ready = page.sdk.initialize();
    expect(page.sent).toHaveLength(1);
    expect(page.sent[0]).toMatchObject({
      message: { type: 'sdk_hello', payload: { sdkVersion: SDK_VERSION } },
      targetOrigin: '*',
    });
    expect(page.last().sessionId).toBeUndefined();
    page.answerHello(['LIFECYCLE', 'PROGRESS', 'SOMETHING_NEWER']);
    await expect(ready).resolves.toEqual(['LIFECYCLE', 'PROGRESS']);
  });

  it('starts once, however often initialize is called', async () => {
    const page = setUp();
    const first = page.sdk.initialize();
    const second = page.sdk.initialize();
    page.answerHello(['PROGRESS']);
    await expect(first).resolves.toEqual(['PROGRESS']);
    await expect(second).resolves.toEqual(['PROGRESS']);
    await expect(page.sdk.initialize()).resolves.toEqual(['PROGRESS']);
    expect(page.sentTypes()).toEqual(['sdk_hello']);
    expect(page.listeners.size).toBe(1);
  });

  it('ignores host_init from a window that is not the parent', async () => {
    const page = setUp();
    const ready = page.sdk.initialize();
    const other = { postMessage: vi.fn() };
    page.deliver(
      createMessage(
        'host_init',
        { capabilities: ['PROGRESS'], protocolVersion: 1 },
        { sessionId: SESSION },
      ),
      { source: other, origin: 'https://evil.example' },
    );
    await vi.advanceTimersByTimeAsync(HANDSHAKE_TIMEOUT_MS);
    await expect(ready).resolves.toEqual([]);
  });

  it('ignores what is not a host_init, and a host_init it cannot speak', async () => {
    const page = setUp();
    const ready = page.sdk.initialize();
    page.deliver({ channel: 'other', type: 'host_init' });
    page.deliver('hello');
    page.fromHost('host_pause', { reason: 'user' });
    page.fromHost('host_init', { capabilities: ['PROGRESS'], protocolVersion: 2 });
    page.answerHello(['ADS_REWARDED']);
    await expect(ready).resolves.toEqual(['ADS_REWARDED']);
  });

  it('switches to no-op mode when no host answers in time', async () => {
    const page = setUp();
    const ready = page.sdk.initialize();
    await vi.advanceTimersByTimeAsync(HANDSHAKE_TIMEOUT_MS - 1);
    expect(page.listeners.size).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(ready).resolves.toEqual([]);
    expect(page.listeners.size).toBe(0);
    // A late answer changes nothing.
    page.answerHello();
    page.sdk.gameReady();
    await flush();
    expect(page.sentTypes()).toEqual(['sdk_hello']);
  });

  it('waits as long as it is told to', async () => {
    const page = setUp({ handshakeTimeoutMs: 50 });
    const ready = page.sdk.initialize();
    await vi.advanceTimersByTimeAsync(50);
    await expect(ready).resolves.toEqual([]);
  });

  it.each([
    ['a top-level page, its own parent', 'self'],
    ['a window without a parent', 'none'],
  ] as const)(
    'is in no-op mode at once in %s, and every call resolves safely',
    async (_name, kind) => {
      const listeners = new Set<(event: SdkMessageEvent) => void>();
      const posted = vi.fn();
      const page: SdkWindow & { postMessage: typeof posted } = {
        get parent() {
          return kind === 'self' ? page : null;
        },
        postMessage: posted,
        addEventListener: (_type, listener) => listeners.add(listener),
        removeEventListener: (_type, listener) => listeners.delete(listener),
      };
      const sdk = createGameSdk({ window: page });
      await expect(sdk.initialize()).resolves.toEqual([]);
      sdk.loadingProgress(50);
      sdk.gameReady();
      sdk.gameOver(10);
      sdk.fatalError('Broken');
      await expect(sdk.requestAd('rewarded')).resolves.toEqual({
        status: 'unavailable',
        rewarded: false,
      });
      await expect(sdk.saveProgress({ level: 2 })).resolves.toBe(false);
      await expect(sdk.loadProgress()).resolves.toBeNull();
      expect(listeners.size).toBe(0);
      expect(posted).not.toHaveBeenCalled();
    },
  );

  it('uses the global window when none is given', () => {
    const posted = vi.fn();
    const added = vi.fn();
    vi.stubGlobal('window', {
      parent: { postMessage: posted },
      addEventListener: added,
      removeEventListener: vi.fn(),
    });
    try {
      void createGameSdk().initialize();
      expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: 'sdk_hello' }), '*');
      expect(added).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the lifecycle calls', () => {
  it('send nothing before initialize, and are sent once the handshake is done', async () => {
    const page = setUp();
    page.sdk.gameStarted();
    await flush();
    expect(page.sent).toEqual([]);

    const ready = page.sdk.initialize();
    page.sdk.loadingProgress(40);
    await flush();
    expect(page.sentTypes()).toEqual(['sdk_hello']);
    page.answerHello();
    await ready;
    page.sdk.gameReady();
    await flush();
    expect(page.sentTypes()).toEqual(['sdk_hello', 'loading_progress', 'game_ready']);
  });

  it('go only to the host origin, with the session id', async () => {
    const page = setUp();
    await page.connect();
    page.sdk.loadingProgress(12.5);
    page.sdk.gameReady();
    page.sdk.gameStarted();
    page.sdk.gamePaused();
    page.sdk.gameResumed();
    page.sdk.gameOver(1200);
    page.sdk.fatalError('Out of memory');
    await flush();
    const later = page.sent.slice(1);
    expect(later.map(({ message }) => [message.type, message.payload])).toEqual([
      ['loading_progress', { percent: 12.5 }],
      ['game_ready', {}],
      ['game_started', {}],
      ['game_paused', {}],
      ['game_resumed', {}],
      ['game_over', { score: 1200 }],
      ['fatal_error', { message: 'Out of memory' }],
    ]);
    for (const { message, targetOrigin } of later) {
      expect(targetOrigin).toBe(HOST_ORIGIN);
      expect(message.sessionId).toBe(SESSION);
    }
  });

  it('keep the values inside what the host accepts', async () => {
    const page = setUp();
    await page.connect();
    page.sdk.loadingProgress(-5);
    page.sdk.loadingProgress(140);
    page.sdk.loadingProgress(Number.NaN);
    page.sdk.gameOver();
    page.sdk.gameOver(Number.POSITIVE_INFINITY);
    page.sdk.fatalError('x'.repeat(MAX_ERROR_MESSAGE_LENGTH + 20));
    await flush();
    expect(page.sent.slice(1).map(({ message }) => message.payload)).toEqual([
      { percent: 0 },
      { percent: 100 },
      {},
      {},
      { message: 'x'.repeat(MAX_ERROR_MESSAGE_LENGTH) },
    ]);
  });
});

describe('requestAd', () => {
  it('resolves with the host answer to its own request', async () => {
    const page = setUp();
    await page.connect(['ADS_REWARDED']);
    const result = page.sdk.requestAd('rewarded');
    await flush();
    const request = page.last();
    expect(request).toMatchObject({ type: 'ad_request', payload: { adType: 'rewarded' } });
    expect(request.requestId).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(page.sent.at(-1)?.targetOrigin).toBe(HOST_ORIGIN);

    page.fromHost(
      'ad_result',
      { status: 'shown', rewarded: true },
      { requestId: request.requestId },
    );
    await expect(result).resolves.toEqual({ status: 'shown', rewarded: true });
  });

  it('ignores answers from elsewhere, for another session, of the wrong type or to another request', async () => {
    const page = setUp();
    await page.connect();
    const result = page.sdk.requestAd('interstitial');
    await flush();
    const requestId = page.lastRequestId();
    const answer = createMessage(
      'ad_result',
      { status: 'shown', rewarded: true },
      { sessionId: SESSION, requestId },
    );
    page.deliver(answer, { origin: 'https://evil.example' });
    page.deliver(answer, { source: { postMessage: vi.fn() } });
    page.fromHost(
      'ad_result',
      { status: 'shown', rewarded: true },
      { requestId, sessionId: 'session_other_1' },
    );
    page.fromHost('progress_saved', { ok: true }, { requestId });
    page.fromHost('ad_result', { status: 'shown', rewarded: true }, { requestId: 'request_other' });
    page.deliver({ ...answer, payload: { status: 'maybe' } });
    page.fromHost('ad_result', { status: 'skipped', rewarded: false }, { requestId });
    await expect(result).resolves.toEqual({ status: 'skipped', rewarded: false });
    // A second answer to a finished request is ignored.
    page.fromHost('ad_result', { status: 'shown', rewarded: true }, { requestId });
  });

  it('always resolves: unavailable when the host never answers', async () => {
    const page = setUp();
    await page.connect();
    let result: unknown = 'waiting';
    void page.sdk.requestAd('interstitial').then((value) => (result = value));
    await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS - 1);
    expect(result).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toEqual({ status: 'unavailable', rewarded: false });
    // The late answer finds no open request.
    page.fromHost(
      'ad_result',
      { status: 'shown', rewarded: true },
      { requestId: page.lastRequestId() },
    );
  });

  it('is unavailable at once, without asking, for an ad type the game may not request', async () => {
    const page = setUp();
    await page.connect(['ADS_INTERSTITIAL']);
    await expect(page.sdk.requestAd('rewarded')).resolves.toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(page.sentTypes()).toEqual(['sdk_hello']);
  });

  it('is unavailable for an ad type it does not know, as a plain script call could send', async () => {
    const page = setUp();
    await page.connect();
    const adTypes: readonly unknown[] = ['banner', 'toString'];
    for (const adType of adTypes) {
      // @ts-expect-error -- a game without types can pass anything.
      await expect(page.sdk.requestAd(adType)).resolves.toEqual({
        status: 'unavailable',
        rewarded: false,
      });
    }
    expect(page.sentTypes()).toEqual(['sdk_hello']);
  });

  it('is unavailable before initialize', async () => {
    const page = setUp();
    await expect(page.sdk.requestAd('interstitial')).resolves.toEqual({
      status: 'unavailable',
      rewarded: false,
    });
    expect(page.sent).toEqual([]);
  });

  it('keeps several requests apart', async () => {
    const page = setUp();
    await page.connect();
    const first = page.sdk.requestAd('interstitial');
    const second = page.sdk.requestAd('interstitial');
    await flush();
    const [firstId, secondId] = page.sent.slice(1).map(({ message }) => message.requestId);
    expect(firstId).not.toBe(secondId);
    page.fromHost('ad_result', { status: 'skipped', rewarded: false }, { requestId: secondId });
    page.fromHost('ad_result', { status: 'shown', rewarded: false }, { requestId: firstId });
    await expect(first).resolves.toEqual({ status: 'shown', rewarded: false });
    await expect(second).resolves.toEqual({ status: 'skipped', rewarded: false });
  });

  it('waits as long as it is told to', async () => {
    const page = setUp({ adTimeoutMs: 100 });
    await page.connect();
    const result = page.sdk.requestAd('interstitial');
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toEqual({ status: 'unavailable', rewarded: false });
  });
});

describe('saving and loading progress', () => {
  it('saves and loads through the host', async () => {
    const page = setUp();
    await page.connect(['PROGRESS']);
    const saved = page.sdk.saveProgress({ level: 4, items: ['key'] });
    await flush();
    expect(page.last()).toMatchObject({
      type: 'progress_save',
      payload: { data: { level: 4, items: ['key'] } },
    });
    page.fromHost('progress_saved', { ok: true }, { requestId: page.lastRequestId() });
    await expect(saved).resolves.toBe(true);

    const loaded = page.sdk.loadProgress();
    await flush();
    expect(page.last().type).toBe('progress_load');
    page.fromHost('progress_loaded', { data: { level: 4 } }, { requestId: page.lastRequestId() });
    await expect(loaded).resolves.toEqual({ level: 4 });
  });

  it('passes on a refusal and an empty save', async () => {
    const page = setUp();
    await page.connect(['PROGRESS']);
    const saved = page.sdk.saveProgress(1);
    const loaded = page.sdk.loadProgress();
    await flush();
    const [saveId, loadId] = page.sent.slice(1).map(({ message }) => message.requestId);
    page.fromHost('progress_loaded', { data: null }, { requestId: loadId });
    page.fromHost('progress_saved', { ok: false }, { requestId: saveId });
    await expect(saved).resolves.toBe(false);
    await expect(loaded).resolves.toBeNull();
  });

  it('ignores an answer of the wrong type', async () => {
    const page = setUp();
    await page.connect(['PROGRESS']);
    const saved = page.sdk.saveProgress(1);
    await flush();
    const saveId = page.lastRequestId();
    const loaded = page.sdk.loadProgress();
    await flush();
    const loadId = page.lastRequestId();
    page.fromHost('progress_loaded', { data: 7 }, { requestId: saveId });
    page.fromHost('progress_saved', { ok: true }, { requestId: loadId });
    page.fromHost('progress_saved', { ok: true }, { requestId: saveId });
    page.fromHost('progress_loaded', { data: 7 }, { requestId: loadId });
    await expect(saved).resolves.toBe(true);
    await expect(loaded).resolves.toBe(7);
  });

  it('rejects data that is too large or not JSON, and sends nothing', async () => {
    const page = setUp();
    await page.connect(['PROGRESS']);
    await expect(page.sdk.saveProgress('x'.repeat(MAX_PROGRESS_BYTES))).rejects.toThrow(RangeError);
    // @ts-expect-error -- a game without types can pass anything.
    await expect(page.sdk.saveProgress(() => 1)).rejects.toThrow(RangeError);
    // The largest value that fits: a string of n characters is n + 2 bytes as JSON.
    void page.sdk.saveProgress('x'.repeat(MAX_PROGRESS_BYTES - 2));
    await flush();
    expect(page.sentTypes()).toEqual(['sdk_hello', 'progress_save']);
  });

  it('counts as refused without the capability, in no-op mode or when the host never answers', async () => {
    const without = setUp();
    await without.connect(['LIFECYCLE']);
    await expect(without.sdk.saveProgress(1)).resolves.toBe(false);
    await expect(without.sdk.loadProgress()).resolves.toBeNull();
    expect(without.sentTypes()).toEqual(['sdk_hello']);

    const silent = setUp();
    await silent.connect(['PROGRESS']);
    const saved = silent.sdk.saveProgress(1);
    const loaded = silent.sdk.loadProgress();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await expect(saved).resolves.toBe(false);
    await expect(loaded).resolves.toBeNull();

    const shortWait = setUp({ requestTimeoutMs: 20 });
    await shortWait.connect(['PROGRESS']);
    const quick = shortWait.sdk.loadProgress();
    await vi.advanceTimersByTimeAsync(20);
    await expect(quick).resolves.toBeNull();
  });
});

describe('host events', () => {
  it('reach the listeners of pause, resume and mute until they stop', async () => {
    const page = setUp();
    await page.connect();
    const pause = vi.fn();
    const resume = vi.fn();
    const mute = vi.fn();
    const stopPause = page.sdk.on('pause', pause);
    page.sdk.on('resume', resume);
    page.sdk.on('mute', mute);
    page.fromHost('host_pause', { reason: 'ad' });
    page.fromHost('host_resume', { reason: 'ad' });
    page.fromHost('host_mute', { muted: true });
    expect(pause).toHaveBeenCalledWith({ reason: 'ad' });
    expect(resume).toHaveBeenCalledWith({ reason: 'ad' });
    expect(mute).toHaveBeenCalledWith({ muted: true });

    stopPause();
    page.fromHost('host_pause', { reason: 'visibility' });
    expect(pause).toHaveBeenCalledOnce();
  });

  it('are ignored from elsewhere, for another session, or as another init', async () => {
    const page = setUp();
    await page.connect();
    const pause = vi.fn();
    page.sdk.on('pause', pause);
    const message = createMessage('host_pause', { reason: 'user' }, { sessionId: SESSION });
    page.deliver(message, { origin: 'https://evil.example' });
    page.deliver(message, { source: { postMessage: vi.fn() } });
    page.fromHost('host_pause', { reason: 'user' }, { sessionId: 'session_other_1' });
    page.deliver({ ...message, direction: 'game-to-host' });
    page.answerHello([]);
    expect(pause).not.toHaveBeenCalled();
  });
});
