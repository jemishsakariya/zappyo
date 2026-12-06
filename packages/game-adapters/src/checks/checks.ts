/**
 * The checks run in the player's `checking` state, before any frame exists
 * (kyp/frontend/game-player.md section 7). Each is a plain function of the game's requirements and the
 * browser environment, and answers with a reason code; the player UI owns the wording.
 */
import type { GameOrientation, GameType, SupportedDevice } from '@zappyo/validation';

import type { BrowserEnvironment, WebGLSupport } from './environment.js';

/** The fields of a playable game that the checks read. */
export interface GameRequirements {
  readonly engine: GameType;
  readonly supportedDevices: readonly SupportedDevice[];
  readonly requiresKeyboard: boolean;
  readonly requiresWebGL: boolean;
  readonly orientation: GameOrientation;
}

/** Why a game cannot run here. Recorded as "unsupported", never as a load failure. */
export const UNSUPPORTED_REASONS = [
  'device-not-supported',
  'needs-keyboard',
  'no-webgl',
  'no-webgl2',
  'no-webassembly',
  'offline',
] as const;
export type UnsupportedReason = (typeof UNSUPPORTED_REASONS)[number];

export type CheckResult =
  | { readonly outcome: 'pass' }
  | { readonly outcome: 'unsupported'; readonly reason: UnsupportedReason }
  /** The device is held the wrong way: wait until it is turned. */
  | { readonly outcome: 'rotate' };

export type GameCheck = (game: GameRequirements, environment: BrowserEnvironment) => CheckResult;

const PASS: CheckResult = { outcome: 'pass' };

function unsupported(reason: UnsupportedReason): CheckResult {
  return { outcome: 'unsupported', reason };
}

/** Engines whose builds always need WebGL 2, whatever `requiresWebGL` says. */
const ENGINES_NEEDING_WEBGL2: readonly GameType[] = ['UNITY_WEBGL'];

/** Engines whose builds always run on WebAssembly. */
const ENGINES_NEEDING_WEBASSEMBLY: readonly GameType[] = ['UNITY_WEBGL', 'GODOT'];

const WEBGL_LEVEL: Record<WebGLSupport, number> = { none: 0, webgl1: 1, webgl2: 2 };

export const checkDevice: GameCheck = (game, environment) =>
  game.supportedDevices.includes(environment.deviceType)
    ? PASS
    : unsupported('device-not-supported');

export const checkKeyboard: GameCheck = (game, environment) =>
  game.requiresKeyboard && !environment.hasKeyboard ? unsupported('needs-keyboard') : PASS;

export const checkWebGL: GameCheck = (game, environment) => {
  const has = WEBGL_LEVEL[environment.webgl];
  if (ENGINES_NEEDING_WEBGL2.includes(game.engine)) {
    return has >= WEBGL_LEVEL.webgl2 ? PASS : unsupported('no-webgl2');
  }
  return game.requiresWebGL && has === WEBGL_LEVEL.none ? unsupported('no-webgl') : PASS;
};

export const checkWebAssembly: GameCheck = (game, environment) =>
  ENGINES_NEEDING_WEBASSEMBLY.includes(game.engine) && !environment.hasWebAssembly
    ? unsupported('no-webassembly')
    : PASS;

export const checkOnline: GameCheck = (_game, environment) =>
  environment.isOnline ? PASS : unsupported('offline');

/** Only a phone is asked to turn: a desktop window cannot, and a tablet shows the game letterboxed. */
export const checkOrientation: GameCheck = (game, environment) => {
  const isWrongWay =
    environment.deviceType === 'PHONE' &&
    game.orientation !== 'ANY' &&
    game.orientation !== environment.orientation;
  return isWrongWay ? { outcome: 'rotate' } : PASS;
};

/**
 * In order: what can never change on this device first, then being online, then the way the phone is
 * held, which the visitor can fix by turning it.
 */
export const GAME_CHECKS: readonly GameCheck[] = [
  checkDevice,
  checkKeyboard,
  checkWebGL,
  checkWebAssembly,
  checkOnline,
  checkOrientation,
];

/** The first check that does not pass, or a pass. */
export function runChecks(game: GameRequirements, environment: BrowserEnvironment): CheckResult {
  for (const check of GAME_CHECKS) {
    const result = check(game, environment);
    if (result.outcome !== 'pass') {
      return result;
    }
  }
  return PASS;
}
