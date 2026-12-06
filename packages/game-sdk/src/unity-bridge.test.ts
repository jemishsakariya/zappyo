/**
 * The Unity WebGL bridge (`examples/unity/ZappyoSdk.jslib`), run the way Emscripten merges it into a Unity
 * build: `mergeInto(LibraryManager.library, …)`, with `$ZappyoBridgeState` as the global
 * `ZappyoBridgeState`. Unity itself is faked: strings pass as themselves instead of memory pointers, and
 * `SendMessage` is recorded. A real Unity build is checked in P2-FE-15.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

const JSLIB = readFileSync(
  join(import.meta.dirname, '..', 'examples', 'unity', 'ZappyoSdk.jslib'),
  'utf8',
);

type Listener = (event: Record<string, unknown>) => void;

/** A stand-in for `window.ZappyoGameSDK`, answering as the test says. */
function fakeSdk(answers: { features?: string[]; saveRejects?: boolean } = {}) {
  const listeners = new Map<string, Listener>();
  return {
    listeners,
    sdk: {
      initialize: vi.fn(() => Promise.resolve(answers.features ?? [])),
      loadingProgress: vi.fn(),
      gameReady: vi.fn(),
      gameStarted: vi.fn(),
      gamePaused: vi.fn(),
      gameResumed: vi.fn(),
      gameOver: vi.fn(),
      fatalError: vi.fn(),
      requestAd: vi.fn(() => Promise.resolve({ status: 'shown', rewarded: true })),
      saveProgress: vi.fn(() =>
        answers.saveRejects === true
          ? Promise.reject(new RangeError('Too large'))
          : Promise.resolve(true),
      ),
      loadProgress: vi.fn((): Promise<unknown> => Promise.resolve({ level: 3 })),
      on: vi.fn((event: string, listener: Listener) => {
        listeners.set(event, listener);
        return () => undefined;
      }),
    },
  };
}

/** The bridge merged into a fake Unity build, with or without the SDK on the page. */
function loadBridge(sdk: object | null) {
  const library: Record<string, unknown> = {};
  const sent: Array<[string, string, string]> = [];
  const context: Record<string, unknown> = {
    window: sdk === null ? {} : { ZappyoGameSDK: sdk },
    LibraryManager: { library },
    mergeInto: (target: Record<string, unknown>, source: Record<string, unknown>) =>
      Object.assign(target, source),
    autoAddDeps: vi.fn(),
    UTF8ToString: (pointer: unknown) => String(pointer),
    SendMessage: (objectName: string, method: string, value: string) => {
      sent.push([objectName, method, value]);
    },
    JSON,
  };
  runInNewContext(JSLIB, context);
  context['ZappyoBridgeState'] = library['$ZappyoBridgeState'];
  const call = (name: string, ...args: unknown[]): unknown => {
    const method = library[name];
    if (typeof method !== 'function') {
      throw new Error(`The bridge has no ${name}.`);
    }
    return Reflect.apply(method, undefined, args);
  };
  /** What was sent to the game object, without the answer to `ZappyoInitialize`, which comes later. */
  const answers = (): Array<[string, string, string]> =>
    sent.filter(([, method]) => method !== 'OnZappyoInitialized');
  return { library, sent, answers, call, context };
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('the Unity bridge', () => {
  it('declares its shared state as a dependency, as Emscripten needs', () => {
    const { context, library } = loadBridge(null);
    expect(context['autoAddDeps']).toHaveBeenCalledWith(expect.anything(), '$ZappyoBridgeState');
    expect(Object.keys(library).filter((name) => name.startsWith('Zappyo'))).toEqual([
      'ZappyoInitialize',
      'ZappyoLoadingProgress',
      'ZappyoGameReady',
      'ZappyoGameStarted',
      'ZappyoGamePaused',
      'ZappyoGameResumed',
      'ZappyoGameOver',
      'ZappyoFatalError',
      'ZappyoRequestAd',
      'ZappyoSaveProgress',
      'ZappyoLoadProgress',
    ]);
  });

  it('initialises the SDK and sends the features and host events to the game object', async () => {
    const fake = fakeSdk({ features: ['LIFECYCLE', 'PROGRESS'] });
    const bridge = loadBridge(fake.sdk);
    bridge.call('ZappyoInitialize', 'ZappyoSdk');
    await flush();
    fake.listeners.get('pause')?.({ reason: 'ad' });
    fake.listeners.get('resume')?.({ reason: 'ad' });
    fake.listeners.get('mute')?.({ muted: true });
    fake.listeners.get('mute')?.({ muted: false });
    expect(bridge.sent).toEqual([
      ['ZappyoSdk', 'OnZappyoInitialized', 'LIFECYCLE,PROGRESS'],
      ['ZappyoSdk', 'OnZappyoPause', 'ad'],
      ['ZappyoSdk', 'OnZappyoResume', 'ad'],
      ['ZappyoSdk', 'OnZappyoMute', 'true'],
      ['ZappyoSdk', 'OnZappyoMute', 'false'],
    ]);
  });

  it('passes the lifecycle calls to the SDK', () => {
    const fake = fakeSdk();
    const bridge = loadBridge(fake.sdk);
    bridge.call('ZappyoLoadingProgress', 55.5);
    bridge.call('ZappyoGameReady');
    bridge.call('ZappyoGameStarted');
    bridge.call('ZappyoGamePaused');
    bridge.call('ZappyoGameResumed');
    bridge.call('ZappyoGameOver', 1, 1200);
    bridge.call('ZappyoGameOver', 0, 0);
    bridge.call('ZappyoFatalError', 'Out of memory');
    expect(fake.sdk.loadingProgress).toHaveBeenCalledWith(55.5);
    expect(fake.sdk.gameReady).toHaveBeenCalledOnce();
    expect(fake.sdk.gameStarted).toHaveBeenCalledOnce();
    expect(fake.sdk.gamePaused).toHaveBeenCalledOnce();
    expect(fake.sdk.gameResumed).toHaveBeenCalledOnce();
    expect(fake.sdk.gameOver.mock.calls).toEqual([[1200], []]);
    expect(fake.sdk.fatalError).toHaveBeenCalledWith('Out of memory');
  });

  it('sends the answers to ads, saving and loading as strings', async () => {
    const fake = fakeSdk();
    const bridge = loadBridge(fake.sdk);
    bridge.call('ZappyoInitialize', 'Game');
    bridge.call('ZappyoRequestAd', 'rewarded');
    bridge.call('ZappyoSaveProgress', '{"level":3}');
    bridge.call('ZappyoLoadProgress');
    await flush();
    expect(fake.sdk.requestAd).toHaveBeenCalledWith('rewarded');
    expect(fake.sdk.saveProgress).toHaveBeenCalledWith({ level: 3 });
    expect(bridge.answers()).toEqual([
      ['Game', 'OnZappyoAdResult', '{"status":"shown","rewarded":true}'],
      ['Game', 'OnZappyoProgressSaved', 'true'],
      ['Game', 'OnZappyoProgressLoaded', '{"level":3}'],
    ]);
  });

  it('answers "false" for progress that is not JSON or that the SDK refuses, and "" for none saved', async () => {
    const fake = fakeSdk({ saveRejects: true });
    fake.sdk.loadProgress.mockImplementation(() => Promise.resolve(null));
    const bridge = loadBridge(fake.sdk);
    bridge.call('ZappyoInitialize', 'Game');
    bridge.call('ZappyoSaveProgress', 'not json');
    bridge.call('ZappyoSaveProgress', '"far too large"');
    bridge.call('ZappyoLoadProgress');
    await flush();
    expect(fake.sdk.saveProgress).toHaveBeenCalledOnce();
    expect(bridge.answers()).toEqual([
      ['Game', 'OnZappyoProgressSaved', 'false'],
      ['Game', 'OnZappyoProgressSaved', 'false'],
      ['Game', 'OnZappyoProgressLoaded', ''],
    ]);
  });

  it('answers like no-op mode when the page has no SDK', async () => {
    const bridge = loadBridge(null);
    bridge.call('ZappyoInitialize', 'Game');
    bridge.call('ZappyoLoadingProgress', 10);
    bridge.call('ZappyoGameReady');
    bridge.call('ZappyoGameStarted');
    bridge.call('ZappyoGamePaused');
    bridge.call('ZappyoGameResumed');
    bridge.call('ZappyoGameOver', 1, 5);
    bridge.call('ZappyoFatalError', 'Broken');
    bridge.call('ZappyoRequestAd', 'interstitial');
    bridge.call('ZappyoSaveProgress', '{}');
    bridge.call('ZappyoLoadProgress');
    await flush();
    expect(bridge.sent).toEqual([
      ['Game', 'OnZappyoInitialized', ''],
      ['Game', 'OnZappyoAdResult', '{"status":"unavailable","rewarded":false}'],
      ['Game', 'OnZappyoProgressSaved', 'false'],
      ['Game', 'OnZappyoProgressLoaded', ''],
    ]);
  });

  it('sends nothing before the game object is named', async () => {
    const bridge = loadBridge(fakeSdk().sdk);
    bridge.call('ZappyoRequestAd', 'interstitial');
    await flush();
    expect(bridge.sent).toEqual([]);
  });
});
