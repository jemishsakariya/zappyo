/** Fakes shared by the adapter tests: a playable game, a page window and a game frame. */
import { createMessage, type MessagePayload, type MessageType } from '@zappyo/game-sdk';

import type { FrameHosting } from '../frame/frame-builder.js';
import type { GameWindow, HostWindow, MessageEventLike } from '../messaging/host-messenger.js';
import type { ExternalPlayableGame, FrameElement, HostedPlayableGame } from '../types.js';

export const SAMPLE_GAME: HostedPlayableGame = {
  title: 'Car Racing',
  gameKey: 'g7k2m9xq4',
  buildId: '0f8b6a52-3c1d-4e7f-9a2b-5c6d7e8f9a0b',
  entryPoint: 'index.html',
  runtimeParameters: {},
  orientation: 'ANY',
  isFullscreenAllowed: true,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  engine: 'HTML5',
  integrationMethod: 'ZIP_UPLOAD',
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
  requiresKeyboard: false,
  requiresWebGL: false,
  capabilities: ['LIFECYCLE'],
  loadingTimeoutSeconds: 60,
  minMemoryMb: null,
  aspectRatio: '16:9',
  iconUrl: 'https://cdn.zappyo.games/media/car-racing-icon.webp',
  artworkUrl: 'https://cdn.zappyo.games/media/car-racing-artwork.webp',
};

/** The sample game on a trusted external site instead of our game domain. */
export const SAMPLE_EXTERNAL_GAME: ExternalPlayableGame = {
  title: 'Car Racing',
  gameKey: 'g7k2m9xq4',
  externalUrl: 'https://games.example.com/car-racing/play?lang=en',
  orientation: 'ANY',
  isFullscreenAllowed: true,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  engine: 'EXTERNAL_IFRAME',
  integrationMethod: 'EXTERNAL_URL',
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
  requiresKeyboard: false,
  requiresWebGL: false,
  capabilities: [],
  loadingTimeoutSeconds: 60,
  minMemoryMb: null,
  aspectRatio: '16:9',
  iconUrl: 'https://cdn.zappyo.games/media/car-racing-icon.webp',
  artworkUrl: 'https://cdn.zappyo.games/media/car-racing-artwork.webp',
};

export const PRODUCTION: FrameHosting = {
  gameDomain: 'play.zappyo.games',
  protocol: 'https',
  siteOrigin: 'https://zappyo.games',
};

export interface FakePage {
  readonly host: HostWindow;
  readonly frame: FrameElement;
  /** What the host posted to the game, with the target origin. */
  readonly posted: ReadonlyArray<{ message: unknown; targetOrigin: string }>;
  /** Fires the frame's `load` event. */
  readonly load: () => void;
  /** Delivers a message from the game frame's window, as if from `origin`. */
  readonly post: (data: unknown, origin: string) => void;
  /** How many `message` and `load` listeners are left. */
  readonly listenerCount: () => number;
}

/** A page window, a frame and its window, wired like a browser would. */
export function fakePage(): FakePage {
  const messageListeners = new Set<(event: MessageEventLike) => void>();
  const loadListeners = new Set<() => void>();
  const posted: Array<{ message: unknown; targetOrigin: string }> = [];
  const gameWindow: GameWindow = {
    postMessage: (message, targetOrigin) => posted.push({ message, targetOrigin }),
  };
  const host: HostWindow = {
    addEventListener: (_type, listener) => messageListeners.add(listener),
    removeEventListener: (_type, listener) => messageListeners.delete(listener),
  };
  const frame: FrameElement = {
    contentWindow: gameWindow,
    addEventListener: (_type, listener) => loadListeners.add(listener),
    removeEventListener: (_type, listener) => loadListeners.delete(listener),
  };
  return {
    host,
    frame,
    posted,
    load: () => {
      for (const listener of [...loadListeners]) {
        listener();
      }
    },
    post: (data: unknown, origin: string) => {
      for (const listener of [...messageListeners]) {
        listener({ origin, source: gameWindow, data });
      }
    },
    listenerCount: () => messageListeners.size + loadListeners.size,
  };
}

/** A message from the game, as the SDK builds it. */
export function gameMessage<Type extends MessageType>(
  type: Type,
  payload: MessagePayload<Type>,
  ids: { sessionId?: string; requestId?: string } = {},
): unknown {
  return createMessage(type, payload, ids);
}
