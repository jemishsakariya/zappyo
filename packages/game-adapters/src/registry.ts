/**
 * Which adapter loads a game (kyp/frontend/game-player.md section 4, "The registry"). Which adapter a game
 * needs is data (`adapter-names.ts`), never `if` statements in the player.
 */
import { customAdapter } from './adapters/custom.adapter.js';
import { externalIframeAdapter } from './adapters/external-iframe.adapter.js';
import { hostedHtml5Adapter } from './adapters/hosted-html5.adapter.js';
import { unityWebglAdapter } from './adapters/unity-webgl.adapter.js';
import type { GameAdapter, PlayableGame } from './types.js';

/**
 * The adapters in the order they are asked; the first whose `canHandle` says yes loads the game. The
 * special ones come before the general ones.
 */
export const GAME_ADAPTERS: readonly GameAdapter[] = [
  customAdapter,
  externalIframeAdapter,
  unityWebglAdapter,
  hostedHtml5Adapter,
];

/**
 * The adapter for a game, or `null` when none can load it: a configuration bug, which the player shows
 * as its error state and logs.
 */
export function resolveAdapter(
  game: PlayableGame,
  adapters: readonly GameAdapter[] = GAME_ADAPTERS,
): GameAdapter | null {
  return adapters.find((adapter) => adapter.canHandle(game)) ?? null;
}
