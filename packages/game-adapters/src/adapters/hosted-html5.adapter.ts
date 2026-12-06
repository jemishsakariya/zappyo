/**
 * The default adapter: any static build hosted on the game domain (HTML5, Canvas, Phaser, Construct,
 * Godot, PlayCanvas, Three.js; kyp/frontend/game-player.md section 4).
 *
 * When is the game ready? With the SDK, when it sends `game_ready`. Without it, when the frame's `load`
 * event fires. A game counts as using the SDK once its `sdk_hello` has arrived; if `load` comes first, the
 * game is ready then (section 11).
 */
import { runChecks } from '../checks/checks.js';
import {
  buildFrameSpec,
  FrameBuildError,
  type FrameHosting,
  type FrameSpec,
} from '../frame/frame-builder.js';
import { createHostMessenger } from '../messaging/host-messenger.js';
import { adapterNameFor } from './adapter-names.js';
import type {
  AdapterCallbacks,
  AttachContext,
  AdapterHandle,
  GameAdapter,
  PlayableGame,
} from '../types.js';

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

  function becomeReady(): void {
    if (!isReady) {
      isReady = true;
      callbacks.onReady();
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
        becomeReady();
      } else if (message.type === 'fatal_error') {
        callbacks.onFatalError(message.payload.message);
      }
      callbacks.onMessage(message);
    },
    ...(callbacks.onDrop === undefined ? {} : { onDrop: callbacks.onDrop }),
  });

  function onLoad(): void {
    if (!usesSdk) {
      becomeReady();
    }
  }
  frame.addEventListener('load', onLoad);

  return {
    messenger,
    detach: () => {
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
