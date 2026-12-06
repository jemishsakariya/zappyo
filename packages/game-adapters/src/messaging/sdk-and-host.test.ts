/**
 * The Game SDK and the host messenger talking to each other through two linked fake windows, the way a
 * game frame and the player page do: each `postMessage` is delivered later, as a copy, only when the
 * target origin matches, with the sender's origin and window on the event.
 */
import { createGameSdk, type SdkMessageEvent, type SdkWindow } from '@zappyo/game-sdk';
import type { SdkCapability, ZappyoMessage } from '@zappyo/game-sdk';
import { describe, expect, it, vi } from 'vitest';

import {
  createHostMessenger,
  type GameWindow,
  type HostDropReason,
  type HostWindow,
  type MessageEventLike,
} from './host-messenger.js';

const PAGE_ORIGIN = 'https://zappyo.com';
const GAME_ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';

/** Runs every queued delivery, and what those deliveries start. */
async function settle(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function setUp(capabilities: readonly SdkCapability[]) {
  const pageListeners = new Set<(event: MessageEventLike) => void>();
  const gameListeners = new Set<(event: SdkMessageEvent) => void>();

  /** Delivers like a browser: later, a copy, and only to the right origin. */
  const post = <Event>(
    listeners: Set<(event: Event) => void>,
    event: (data: unknown) => Event,
    targetOrigin: string,
    receiverOrigin: string,
    data: unknown,
  ): void => {
    if (targetOrigin !== '*' && targetOrigin !== receiverOrigin) {
      return;
    }
    const copy: unknown = structuredClone(data);
    setTimeout(() => {
      listeners.forEach((listener) => {
        listener(event(copy));
      });
    }, 0);
  };

  // What the game sees as `window.parent`, and what the page sees as the frame's window.
  const pageAsParent = {
    postMessage: (data: unknown, targetOrigin: string): void => {
      post(
        pageListeners,
        (copy) => ({ origin: GAME_ORIGIN, source: frameWindow, data: copy }),
        targetOrigin,
        PAGE_ORIGIN,
        data,
      );
    },
  };
  const frameWindow: GameWindow = {
    postMessage: (data, targetOrigin) => {
      post(
        gameListeners,
        (copy) => ({ origin: PAGE_ORIGIN, source: pageAsParent, data: copy }),
        targetOrigin,
        GAME_ORIGIN,
        data,
      );
    },
  };
  const page: HostWindow = {
    addEventListener: (_type, listener) => pageListeners.add(listener),
    removeEventListener: (_type, listener) => pageListeners.delete(listener),
  };
  const game: SdkWindow = {
    parent: pageAsParent,
    addEventListener: (_type, listener) => gameListeners.add(listener),
    removeEventListener: (_type, listener) => gameListeners.delete(listener),
  };

  const received: ZappyoMessage[] = [];
  const dropped: HostDropReason[] = [];
  const messenger = createHostMessenger({
    host: page,
    gameWindow: () => frameWindow,
    gameOrigin: GAME_ORIGIN,
    capabilities,
    onMessage: (message) => received.push(message),
    onDrop: (reason) => dropped.push(reason),
  });
  const sdk = createGameSdk({ window: game });
  return { messenger, sdk, received, dropped, types: () => received.map(({ type }) => type) };
}

describe('the SDK and the host messenger', () => {
  it('shake hands, and the game reports progress and ready to the host', async () => {
    const { sdk, types, received, dropped, messenger } = setUp(['LIFECYCLE']);
    const ready = sdk.initialize();
    await settle();
    await expect(ready).resolves.toEqual(['LIFECYCLE']);

    sdk.loadingProgress(75);
    sdk.gameReady();
    sdk.gameOver(300);
    await settle();
    expect(types()).toEqual(['sdk_hello', 'loading_progress', 'game_ready', 'game_over']);
    expect(received[1]?.payload).toEqual({ percent: 75 });
    expect(
      received.every(
        ({ type, sessionId }) => type === 'sdk_hello' || sessionId === messenger.sessionId,
      ),
    ).toBe(true);
    expect(dropped).toEqual([]);
  });

  it('carry an ad request and its answer', async () => {
    const { sdk, received, messenger } = setUp(['ADS_REWARDED']);
    void sdk.initialize();
    await settle();
    const result = sdk.requestAd('rewarded');
    await settle();
    const request = received.at(-1);
    expect(request?.type).toBe('ad_request');
    expect(
      messenger.answer('ad_request', request?.requestId ?? '', { status: 'shown', rewarded: true }),
    ).toBe(true);
    await settle();
    await expect(result).resolves.toEqual({ status: 'shown', rewarded: true });
  });

  it('end a request the player cannot serve with its refusal', async () => {
    const { sdk, messenger } = setUp(['PROGRESS']);
    void sdk.initialize();
    await settle();
    const saved = sdk.saveProgress({ level: 2 });
    const loaded = sdk.loadProgress();
    await settle();
    messenger.refuseOpenRequests();
    await settle();
    await expect(saved).resolves.toBe(false);
    await expect(loaded).resolves.toBeNull();
  });

  it('carry pause, resume and mute to the game', async () => {
    const { sdk, messenger } = setUp([]);
    void sdk.initialize();
    await settle();
    const pause = vi.fn();
    const mute = vi.fn();
    sdk.on('pause', pause);
    sdk.on('mute', mute);
    messenger.send('host_pause', { reason: 'visibility' });
    messenger.send('host_mute', { muted: true });
    await settle();
    expect(pause).toHaveBeenCalledWith({ reason: 'visibility' });
    expect(mute).toHaveBeenCalledWith({ muted: true });
  });
});
