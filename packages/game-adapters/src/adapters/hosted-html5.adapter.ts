/**
 * The default adapter: any static build hosted on the game domain (HTML5, Canvas, Phaser, Construct,
 * Godot, PlayCanvas, Three.js; kyp/frontend/game-player.md section 4).
 *
 * When is the game ready? With the SDK, when it sends `game_ready`. Without it, when the frame's `load`
 * event fires. A game counts as using the SDK once its `sdk_hello` has arrived. The hello is sent before
 * `load`, but a browser may deliver it to us just after `load` (WebKit does, by a few milliseconds), so
 * after `load` we wait `SDK_HELLO_GRACE_MS` for a late hello before the game is ready without the SDK
 * (section 11; decision FE-0022).
 */
import { runChecks } from '../checks/checks.js';
import {
  buildFrameSpec,
  FrameBuildError,
  type FrameHosting,
  type FrameSpec,
} from '../frame/frame-builder.js';
import { createHostMessenger } from '../messaging/host-messenger.js';
import type { ReadySignal } from '../player/player-machine.js';
import { adapterNameFor } from './adapter-names.js';
import type {
  AdapterCallbacks,
  AttachContext,
  AdapterHandle,
  GameAdapter,
  PlayableGame,
} from '../types.js';

/**
 * How long after the frame's `load` a late `sdk_hello` still counts as "this game uses the SDK". A game
 * without the SDK is ready this much later than its `load`.
 */
export const SDK_HELLO_GRACE_MS = 500;

/**
 * The frame of a game whose build we host. An external game here means the registry's data and the game
 * disagree: a configuration bug, shown as the error state.
 */
export function buildHostedFrame(game: PlayableGame, hosting: FrameHosting): FrameSpec {
  if (game.integrationMethod === 'EXTERNAL_URL') {
    throw new FrameBuildError('not-hosted', 'An external game has no build to load.');
  }
  return buildFrameSpec(game, hosting);
}

/**
 * Follows one frame load: messages through a new host messenger, readiness from `game_ready` or `load`.
 * Shared with the adapters that load the same way.
 */
export function attachFrame(context: AttachContext, callbacks: AdapterCallbacks): AdapterHandle {
  const { frame } = context;
  let usesSdk = false;
  let isReady = false;

  function becomeReady(signal: ReadySignal): void {
    if (!isReady) {
      isReady = true;
      callbacks.onReady(signal);
    }
  }

  const messenger = createHostMessenger({
    host: context.host,
    gameWindow: () => frame.contentWindow,
    gameOrigin: new URL(context.frameSpec.src).origin,
    capabilities: context.game.capabilities,
    ...(context.now === undefined ? {} : { now: context.now }),
    onMessage: (message) => {
      if (message.type === 'sdk_hello') {
        usesSdk = true;
      } else if (message.type === 'loading_progress' && !isReady) {
        callbacks.onProgress(message.payload.percent);
      } else if (message.type === 'game_ready') {
        becomeReady('sdk-ready');
      } else if (message.type === 'fatal_error') {
        callbacks.onFatalError(message.payload.message);
      }
      callbacks.onMessage(message);
    },
    ...(callbacks.onDrop === undefined ? {} : { onDrop: callbacks.onDrop }),
  });

  // After `load`, a hello still on its way gets a moment to arrive before we decide there is no SDK.
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  function onLoad(): void {
    if (usesSdk || graceTimer !== undefined) {
      return;
    }
    graceTimer = setTimeout(() => {
      if (!usesSdk) {
        becomeReady('frame-load');
      }
    }, SDK_HELLO_GRACE_MS);
  }
  frame.addEventListener('load', onLoad);

  return {
    messenger,
    detach: () => {
      clearTimeout(graceTimer);
      frame.removeEventListener('load', onLoad);
      messenger.dispose();
    },
  };
}

export const hostedHtml5Adapter: GameAdapter = {
  name: 'hosted-html5',
  canHandle: (game) => adapterNameFor(game) === 'hosted-html5',
  checkSupport: (game, environment) => runChecks(game, environment),
  warnings: () => [],
  buildFrame: buildHostedFrame,
  attach: attachFrame,
};
