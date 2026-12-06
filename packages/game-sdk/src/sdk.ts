/**
 * The Game SDK (kyp/frontend/game-player.md section 9): what a game calls to talk to the Zappyo player.
 *
 * - `initialize()` says hello to the parent window and waits for its `host_init`. Without an answer in
 *   `HANDSHAKE_TIMEOUT_MS` (or outside a frame) the SDK is in no-op mode: every call still works, nothing
 *   is sent, and every request resolves with its refusal.
 * - `host_init` is accepted only from the parent window; its origin becomes the host's, and every later
 *   message goes only to that origin and is accepted only from it.
 * - Calls made before `initialize()` do nothing; calls made while it is waiting are sent once it is done.
 * - Every request has its own time limit, after which it resolves with the refusal: the host drops a
 *   message over its limits without answering (section 10).
 */
import {
  createMessage,
  jsonByteLength,
  knownCapabilities,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_PROGRESS_BYTES,
  parseMessage,
  SUPPORTED_PROTOCOL_VERSIONS,
  type MessagePayload,
  type SdkCapability,
  type ZappyoMessage,
} from './messages.js';

/** The version this SDK says in its hello. */
export const SDK_VERSION = '1.0.0';
/** How long `initialize()` waits for the host before it decides the game is not inside Zappyo. */
export const HANDSHAKE_TIMEOUT_MS = 3_000;
/** How long saving or loading progress may take before it counts as refused. */
export const REQUEST_TIMEOUT_MS = 10_000;
/** How long an ad may take, the ad itself included, before it counts as unavailable. */
export const AD_TIMEOUT_MS = 120_000;

export type AdType = MessagePayload<'ad_request'>['adType'];
export type AdResult = MessagePayload<'ad_result'>;
/** A small JSON value a game saves for the visitor (at most `MAX_PROGRESS_BYTES` as JSON). */
export type ProgressData = MessagePayload<'progress_save'>['data'];

/** What the host can tell the game, and what the listener receives. */
export interface HostEvents {
  readonly pause: MessagePayload<'host_pause'>;
  readonly resume: MessagePayload<'host_resume'>;
  readonly mute: MessagePayload<'host_mute'>;
}
export type HostEventName = keyof HostEvents;

/** A message event as the SDK reads it. A real `MessageEvent` has all of it. */
export interface SdkMessageEvent {
  readonly origin: string;
  readonly source: unknown;
  readonly data: unknown;
}

/** The parts of the game's `window` the SDK uses. A real `window` has all of them. */
export interface SdkWindow {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void } | null;
  addEventListener(type: 'message', listener: (event: SdkMessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: SdkMessageEvent) => void): void;
}

export interface GameSdkOptions {
  /** The game's window. Defaults to the global `window`. */
  readonly window?: SdkWindow;
  readonly handshakeTimeoutMs?: number;
  readonly requestTimeoutMs?: number;
  readonly adTimeoutMs?: number;
}

export interface GameSdk {
  /** Starts the handshake once. Resolves with the features this game may use; none outside Zappyo. */
  readonly initialize: () => Promise<readonly SdkCapability[]>;
  /** Loading progress, 0 to 100, for the player's progress bar. */
  readonly loadingProgress: (percent: number) => void;
  /** The game has loaded and can be shown. */
  readonly gameReady: () => void;
  readonly gameStarted: () => void;
  readonly gamePaused: () => void;
  readonly gameResumed: () => void;
  /** A round ended: a natural break. A score that is not a finite number is left out. */
  readonly gameOver: (score?: number) => void;
  /** The game cannot go on. The player shows its error screen. */
  readonly fatalError: (message: string) => void;
  /** Always resolves: `unavailable` when no ad can be shown. `rewarded` only for a confirmed reward. */
  readonly requestAd: (adType: AdType) => Promise<AdResult>;
  /** Resolves `true` once saved. Rejects when the value is not JSON or is too large. */
  readonly saveProgress: (data: ProgressData) => Promise<boolean>;
  /** The saved value, or `null` (also when nothing can be loaded). */
  readonly loadProgress: () => Promise<ProgressData | null>;
  /** Listens to the host's pause, resume and mute. Returns a function that stops it. */
  readonly on: <Name extends HostEventName>(
    event: Name,
    listener: (payload: HostEvents[Name]) => void,
  ) => () => void;
}

/** The host the handshake found: where to send, as which play session, with which features. */
interface Connection {
  readonly host: { postMessage(message: unknown, targetOrigin: string): void };
  readonly hostOrigin: string;
  readonly sessionId: string;
  readonly capabilities: readonly SdkCapability[];
}

const AD_CAPABILITIES: { readonly [Type in AdType]: SdkCapability } = {
  interstitial: 'ADS_INTERSTITIAL',
  rewarded: 'ADS_REWARDED',
};
const AD_UNAVAILABLE: AdResult = { status: 'unavailable', rewarded: false };

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A random request id: 16 characters of 6 random bits each. */
function createRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => ID_ALPHABET.charAt(byte % 64)).join('');
}

/** Makes an SDK for one game window. The script and the npm package each make one. */
export function createGameSdk(options: GameSdkOptions = {}): GameSdk {
  const browser: SdkWindow = options.window ?? window;
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS;
  const requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const adTimeoutMs = options.adTimeoutMs ?? AD_TIMEOUT_MS;
  const parent = browser.parent;
  const listeners: { [Name in HostEventName]: Set<(payload: HostEvents[Name]) => void> } = {
    pause: new Set(),
    resume: new Set(),
    mute: new Set(),
  };
  /** Open requests by id: each takes the host's answer and says whether it was the right one. */
  const openRequests = new Map<string, (answer: ZappyoMessage) => boolean>();
  let connecting: Promise<Connection | null> | null = null;

  function receive(connection: Connection, event: SdkMessageEvent): void {
    if (event.source !== parent || event.origin !== connection.hostOrigin) {
      return;
    }
    const parsed = parseMessage(event.data, 'host-to-game');
    if (!parsed.ok || parsed.message.sessionId !== connection.sessionId) {
      return;
    }
    const message = parsed.message;
    if (message.requestId !== undefined) {
      const answer = openRequests.get(message.requestId);
      if (answer?.(message) === true) {
        openRequests.delete(message.requestId);
      }
    } else if (message.type === 'host_pause') {
      listeners.pause.forEach((listener) => listener(message.payload));
    } else if (message.type === 'host_resume') {
      listeners.resume.forEach((listener) => listener(message.payload));
    } else if (message.type === 'host_mute') {
      listeners.mute.forEach((listener) => listener(message.payload));
    }
  }

  function connect(): Promise<Connection | null> {
    // A top-level page is its own parent: no host to talk to.
    if (parent === null || Object.is(parent, browser)) {
      return Promise.resolve(null);
    }
    const host = parent;
    return new Promise((resolve) => {
      const onHello = (event: SdkMessageEvent): void => {
        if (event.source !== host) {
          return;
        }
        const parsed = parseMessage(event.data, 'host-to-game');
        if (!parsed.ok || parsed.message.type !== 'host_init') {
          return;
        }
        const { sessionId, payload } = parsed.message;
        if (
          sessionId === undefined ||
          !SUPPORTED_PROTOCOL_VERSIONS.includes(payload.protocolVersion)
        ) {
          return;
        }
        clearTimeout(timer);
        browser.removeEventListener('message', onHello);
        const connection: Connection = {
          host,
          hostOrigin: event.origin,
          sessionId,
          capabilities: knownCapabilities(payload.capabilities),
        };
        browser.addEventListener('message', (next) => {
          receive(connection, next);
        });
        resolve(connection);
      };
      const timer = setTimeout(() => {
        browser.removeEventListener('message', onHello);
        resolve(null);
      }, handshakeTimeoutMs);
      browser.addEventListener('message', onHello);
      // The host's origin is not known yet; the hello carries only the SDK version.
      host.postMessage(createMessage('sdk_hello', { sdkVersion: SDK_VERSION }), '*');
    });
  }

  /** Sends once the handshake is done; nothing in no-op mode or before `initialize()`. */
  function send(build: (connection: Connection) => ZappyoMessage): void {
    void connecting?.then((connection) => {
      if (connection !== null) {
        connection.host.postMessage(build(connection), connection.hostOrigin);
      }
    });
  }

  /**
   * Sends a request and resolves with the host's answer, or with `refusal` when the game lacks the
   * capability, the SDK is in no-op mode, or the answer does not come in `timeoutMs`.
   */
  function request<Answer>(
    capability: SdkCapability,
    refusal: Answer,
    timeoutMs: number,
    build: (ids: { sessionId: string; requestId: string }) => ZappyoMessage,
    read: (answer: ZappyoMessage) => Answer | undefined,
  ): Promise<Answer> {
    if (connecting === null) {
      return Promise.resolve(refusal);
    }
    return connecting.then(
      (connection) =>
        new Promise<Answer>((resolve) => {
          if (connection === null || !connection.capabilities.includes(capability)) {
            resolve(refusal);
            return;
          }
          const requestId = createRequestId();
          const timer = setTimeout(() => {
            openRequests.delete(requestId);
            resolve(refusal);
          }, timeoutMs);
          openRequests.set(requestId, (answer) => {
            const value = read(answer);
            if (value === undefined) {
              return false;
            }
            clearTimeout(timer);
            resolve(value);
            return true;
          });
          connection.host.postMessage(
            build({ sessionId: connection.sessionId, requestId }),
            connection.hostOrigin,
          );
        }),
    );
  }

  function lifecycle(type: 'game_ready' | 'game_started' | 'game_paused' | 'game_resumed'): void {
    send(({ sessionId }) => createMessage(type, {}, { sessionId }));
  }

  return {
    initialize: () => {
      connecting ??= connect();
      return connecting.then((connection) => connection?.capabilities ?? []);
    },
    loadingProgress: (percent) => {
      if (Number.isFinite(percent)) {
        const clamped = Math.min(100, Math.max(0, percent));
        send(({ sessionId }) =>
          createMessage('loading_progress', { percent: clamped }, { sessionId }),
        );
      }
    },
    gameReady: () => {
      lifecycle('game_ready');
    },
    gameStarted: () => {
      lifecycle('game_started');
    },
    gamePaused: () => {
      lifecycle('game_paused');
    },
    gameResumed: () => {
      lifecycle('game_resumed');
    },
    gameOver: (score) => {
      const payload = score !== undefined && Number.isFinite(score) ? { score } : {};
      send(({ sessionId }) => createMessage('game_over', payload, { sessionId }));
    },
    fatalError: (message) => {
      const text = String(message).slice(0, MAX_ERROR_MESSAGE_LENGTH);
      send(({ sessionId }) => createMessage('fatal_error', { message: text }, { sessionId }));
    },
    requestAd: (adType) => {
      if (!Object.hasOwn(AD_CAPABILITIES, adType)) {
        return Promise.resolve(AD_UNAVAILABLE);
      }
      return request(
        AD_CAPABILITIES[adType],
        AD_UNAVAILABLE,
        adTimeoutMs,
        (ids) => createMessage('ad_request', { adType }, ids),
        (answer) => (answer.type === 'ad_result' ? answer.payload : undefined),
      );
    },
    saveProgress: (data) => {
      const bytes = jsonByteLength(data);
      if (bytes === null || bytes > MAX_PROGRESS_BYTES) {
        return Promise.reject(
          new RangeError(`Progress must be JSON of at most ${String(MAX_PROGRESS_BYTES)} bytes.`),
        );
      }
      return request(
        'PROGRESS',
        false,
        requestTimeoutMs,
        (ids) => createMessage('progress_save', { data }, ids),
        (answer) => (answer.type === 'progress_saved' ? answer.payload.ok : undefined),
      );
    },
    loadProgress: () =>
      request<ProgressData | null>(
        'PROGRESS',
        null,
        requestTimeoutMs,
        (ids) => createMessage('progress_load', {}, ids),
        (answer) => (answer.type === 'progress_loaded' ? answer.payload.data : undefined),
      ),
    on: (event, listener) => {
      const set = listeners[event];
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
}
