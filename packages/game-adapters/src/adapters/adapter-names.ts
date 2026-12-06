/**
 * Which adapter each game needs, as data (kyp/frontend/game-player.md section 4, "The registry"): the
 * integration method decides first, then the engine. Each adapter's `canHandle` compares its own name with
 * `adapterNameFor`.
 */
import type { GameType, IntegrationMethod } from '@zappyo/validation';

import type { AdapterName, PlayableGame } from '../types.js';

/** Methods that decide the adapter whatever the engine. Uploaded builds go by their engine. */
export const ADAPTER_BY_METHOD: Readonly<Partial<Record<IntegrationMethod, AdapterName>>> = {
  EXTERNAL_URL: 'external-iframe',
  CUSTOM: 'custom',
};

/** The adapter for each engine of an uploaded build. */
export const ADAPTER_BY_ENGINE: Readonly<Record<GameType, AdapterName>> = {
  HTML5: 'hosted-html5',
  PHASER: 'hosted-html5',
  CONSTRUCT: 'hosted-html5',
  GODOT: 'hosted-html5',
  PLAYCANVAS: 'hosted-html5',
  THREEJS: 'hosted-html5',
  UNITY_WEBGL: 'unity-webgl',
  EXTERNAL_IFRAME: 'external-iframe',
  CUSTOM: 'custom',
};

/** The name of the adapter a game needs. Each adapter's `canHandle` compares its own name with this. */
export function adapterNameFor(
  game: Pick<PlayableGame, 'integrationMethod' | 'engine'>,
): AdapterName {
  return ADAPTER_BY_METHOD[game.integrationMethod] ?? ADAPTER_BY_ENGINE[game.engine];
}
