/**
 * The host side of the `postMessage` protocol (kyp/frontend/game-player.md section 10): one messenger per
 * game frame load. It checks every message the game sends, answers the SDK's hello, keeps track of the
 * game's open requests, and sends only to the game's exact origin.
 *
 * `parseMessage` from `@zappyo/game-sdk` checks the shape of a message (envelope, version, type, direction,
 * ids and payload). This file adds what only the host knows: where the message came from, the play
 * session, the game's capabilities and the rate limit. Dropped messages never throw and never reach the
 * player.
 */
import {
  createMessage,
  parseMessage,
  PROTOCOL_VERSION,
  REQUEST_ANSWERS,
  requiredCapability,
  type DropReason,
  type MessagePayload,
  type SdkCapability,
  type ZappyoMessage,
} from '@zappyo/game-sdk';

import { createRateLimiter, MESSAGE_RATE_LIMITS, type RateLimit } from './rate-limiter.js';

/** Why the host dropped a message: a shape problem from `parseMessage`, or one of the host's own checks. */
export type HostDropReason =
  | DropReason
  | 'wrong-origin'
  | 'wrong-source'
  | 'wrong-session'
  | 'rate-limited'
  | 'missing-capability'
  | 'duplicate-request'
  | 'too-many-requests';

/** The part of a `message` event the host reads. */
export interface MessageEventLike {
  readonly origin: string;
  readonly source: unknown;
  readonly data: unknown;
}

/** The page's own window, where game messages arrive. */
export interface HostWindow {
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
}

/** The game frame's window, which messages are posted to. */
export interface GameWindow {
  postMessage(message: unknown, targetOrigin: string): void;
}

/** A request the game sends and the host answers. */
export type RequestType = keyof typeof REQUEST_ANSWERS;
type AnswerPayload<Type extends RequestType> = MessagePayload<(typeof REQUEST_ANSWERS)[Type]>;

/** What the host sends on its own, outside the handshake and the answers. */
export type HostEventType = 'host_pause' | 'host_resume' | 'host_mute';

/** The answer to a request the game has no capability for, so the SDK is never left waiting. */
export const REFUSED_ANSWERS: { readonly [Type in RequestType]: AnswerPayload<Type> } = {
  ad_request: { status: 'unavailable', rewarded: false },
  progress_save: { ok: false },
  progress_load: { data: null },
};

/** Open requests a game may have at once; more are dropped until the player answers some. */
export const MAX_OPEN_REQUESTS = 8;

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A random play-session id: 22 characters of 6 random bits each. It identifies nobody. */
export function createSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(22));
  // 64 characters, so `byte & 63` picks each one with the same chance.
  return Array.from(bytes, (byte) => ID_ALPHABET.charAt(byte & 63)).join('');
}

export interface HostMessengerOptions {
  readonly host: HostWindow;
  /** The game frame's window, read on every message: it exists only once the frame is in the page. */
  readonly gameWindow: () => GameWindow | null;
  /** The game's exact origin, e.g. `https://g7k2m9xq4.play.zappyo.games`. Never `*`. */
  readonly gameOrigin: string;
  /** The SDK features this game may use (its runtime configuration). */
  readonly capabilities: readonly SdkCapability[];
  /** Defaults to a new random id. */
  readonly sessionId?: string;
  readonly now?: () => number;
  readonly rateLimits?: Readonly<Partial<Record<ZappyoMessage['type'], RateLimit>>>;
  /** Every message that passed all the checks. */
  readonly onMessage: (message: ZappyoMessage) => void;
  /** Every dropped message, for the admin preview's debug log. */
  readonly onDrop?: (reason: HostDropReason, data: unknown) => void;
}

export interface HostMessenger {
  readonly sessionId: string;
  /** Sends a pause, resume or mute to the game. False when the frame has no window or after `dispose`. */
  readonly send: <Type extends HostEventType>(type: Type, payload: MessagePayload<Type>) => boolean;
  /**
   * Answers the game's open request of this type and id, once. False when there is no such open request,
   * when the frame has no window, or after `dispose`.
   */
  readonly answer: <Type extends RequestType>(
    type: Type,
    requestId: string,
    payload: AnswerPayload<Type>,
  ) => boolean;
  /**
   * Answers the open request of this type and id with its refusal (`REFUSED_ANSWERS`), once. False as for
   * `answer`.
   */
  readonly refuse: (type: RequestType, requestId: string) => boolean;
  /**
   * Answers every open request with its refusal (`REFUSED_ANSWERS`), for a player that has no ads or saved
   * progress to give. A request stays open while the frame has no window.
   */
  readonly refuseOpenRequests: () => void;
  /** Stops listening; nothing is sent or answered after this. */
  readonly dispose: () => void;
}

/** Throws unless the value is exactly an http(s) origin: never `*`, `null`, a path or a bare host. */
function checkOrigin(gameOrigin: string): void {
  let url: URL | null = null;
  try {
    // Not `URL.parse`: Safari before 18 does not have it.
    url = new URL(gameOrigin);
  } catch {
    // Left null: refused below.
  }
  const isOrigin =
    url !== null && url.origin === gameOrigin && ['http:', 'https:'].includes(url.protocol);
  if (!isOrigin) {
    throw new TypeError(`The game origin must be an exact http(s) origin, not "${gameOrigin}".`);
  }
}

function isRequestType(type: string): type is RequestType {
  return Object.hasOwn(REQUEST_ANSWERS, type);
}

export function createHostMessenger(options: HostMessengerOptions): HostMessenger {
  const { host, gameOrigin, capabilities, onMessage } = options;
  checkOrigin(gameOrigin);
  const sessionId = options.sessionId ?? createSessionId();
  if (!ID_PATTERN.test(sessionId)) {
    throw new TypeError('The session id must be 8 to 64 letters, digits, "-" or "_".');
  }
  const now = options.now ?? (() => Date.now());
  const limiter = createRateLimiter(options.rateLimits ?? MESSAGE_RATE_LIMITS);
  /** Open requests by id, with their type. */
  const openRequests = new Map<string, RequestType>();
  let isDisposed = false;

  function post(message: ZappyoMessage): boolean {
    const target = options.gameWindow();
    if (isDisposed || target === null) {
      return false;
    }
    // Always the exact origin: if the frame has moved to another site, the browser drops the message.
    target.postMessage(message, gameOrigin);
    return true;
  }

  function refuse(type: RequestType, requestId: string): boolean {
    return post(
      createMessage(REQUEST_ANSWERS[type], REFUSED_ANSWERS[type], { sessionId, requestId }),
    );
  }

  function drop(reason: HostDropReason, data: unknown): void {
    options.onDrop?.(reason, data);
  }

  function receive(event: MessageEventLike): void {
    if (event.origin !== gameOrigin) {
      drop('wrong-origin', event.data);
      return;
    }
    const gameWindow = options.gameWindow();
    if (gameWindow === null || event.source !== gameWindow) {
      drop('wrong-source', event.data);
      return;
    }
    const parsed = parseMessage(event.data, 'game-to-host');
    if (!parsed.ok) {
      drop(parsed.reason, event.data);
      return;
    }
    const message = parsed.message;
    if (message.type !== 'sdk_hello' && message.sessionId !== sessionId) {
      drop('wrong-session', event.data);
      return;
    }
    // Before the capability check, so a game cannot draw unlimited refusals either.
    if (!limiter.allow(message.type, now())) {
      drop('rate-limited', event.data);
      return;
    }
    // `parseMessage` has made sure every request carries a request id.
    const request =
      message.requestId !== undefined && isRequestType(message.type)
        ? { type: message.type, requestId: message.requestId }
        : null;
    if (request !== null && openRequests.has(request.requestId)) {
      drop('duplicate-request', event.data);
      return;
    }
    if (request !== null && openRequests.size >= MAX_OPEN_REQUESTS) {
      drop('too-many-requests', event.data);
      return;
    }
    const capability = requiredCapability(message);
    if (capability !== null && !capabilities.includes(capability)) {
      drop('missing-capability', event.data);
      // Every message that needs a capability is a request: refuse it, so the SDK is not left waiting.
      if (request !== null) {
        refuse(request.type, request.requestId);
      }
      return;
    }
    if (request !== null) {
      openRequests.set(request.requestId, request.type);
    }
    if (message.type === 'sdk_hello') {
      post(
        createMessage(
          'host_init',
          { capabilities: [...capabilities], protocolVersion: PROTOCOL_VERSION },
          { sessionId },
        ),
      );
    }
    onMessage(message);
  }

  host.addEventListener('message', receive);

  return {
    sessionId,
    send: (type, payload) => post(createMessage(type, payload, { sessionId })),
    answer: (type, requestId, payload) => {
      if (openRequests.get(requestId) !== type) {
        return false;
      }
      const isSent = post(createMessage(REQUEST_ANSWERS[type], payload, { sessionId, requestId }));
      if (isSent) {
        openRequests.delete(requestId);
      }
      return isSent;
    },
    refuse: (type, requestId) => {
      if (openRequests.get(requestId) !== type) {
        return false;
      }
      const isSent = refuse(type, requestId);
      if (isSent) {
        openRequests.delete(requestId);
      }
      return isSent;
    },
    refuseOpenRequests: () => {
      for (const [requestId, type] of [...openRequests]) {
        if (refuse(type, requestId)) {
          openRequests.delete(requestId);
        }
      }
    },
    dispose: () => {
      isDisposed = true;
      host.removeEventListener('message', receive);
    },
  };
}
