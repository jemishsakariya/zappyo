/**
 * The player's settings of a game, made from its stored configuration (kyp/frontend/game-player.md
 * section 2). The API's public game resource and the admin panel's private preview both use this, so a
 * preview plays a build exactly as the published game will.
 */
import type { GameType, IntegrationMethod, SupportedDevice } from './game-enums.js';
import type { HostedGamePlay } from './public-game.schemas.js';
import type { RuntimeConfig } from './runtime-config.schemas.js';

/** Engines that cannot draw without WebGL. Phaser and plain HTML5 games can fall back to a 2D canvas. */
export const ENGINES_NEEDING_WEBGL: readonly GameType[] = [
  'UNITY_WEBGL',
  'GODOT',
  'PLAYCANVAS',
  'THREEJS',
];

/** The engine; a game whose type was never detected plays as its method's usual kind. */
export function engineOf(gameType: GameType | null, method: IntegrationMethod): GameType {
  if (gameType !== null) {
    return gameType;
  }
  if (method === 'EXTERNAL_URL') {
    return 'EXTERNAL_IFRAME';
  }
  return method === 'CUSTOM' ? 'CUSTOM' : 'HTML5';
}

/** The parts of the runtime configuration the player reads. */
export type PlayRuntimeSettings = Pick<
  RuntimeConfig,
  | 'aspectRatio'
  | 'orientation'
  | 'isFullscreenAllowed'
  | 'isDesktopOnly'
  | 'loadingTimeoutSeconds'
  | 'iframePermissions'
  | 'sandboxFlags'
  | 'isCrossOriginIsolated'
  | 'sdkCapabilities'
  | 'minMemoryMb'
>;

export interface PlaySettingsSource {
  readonly gameKey: string;
  /** The engine as stored, or `null` when it was never detected. */
  readonly gameType: GameType | null;
  readonly integrationMethod: IntegrationMethod;
  readonly supportedDevices: readonly SupportedDevice[];
  readonly runtime: PlayRuntimeSettings;
}

/** What every playable game has, hosted or external: everything but the build or the external address. */
export type CommonGamePlay = Omit<
  HostedGamePlay,
  'integrationMethod' | 'buildId' | 'entryPoint' | 'runtimeParameters'
>;

export function commonGamePlay(source: PlaySettingsSource): CommonGamePlay {
  const { runtime } = source;
  const engine = engineOf(source.gameType, source.integrationMethod);
  return {
    gameKey: source.gameKey,
    engine,
    aspectRatio: runtime.aspectRatio,
    orientation: runtime.orientation,
    supportedDevices: runtime.isDesktopOnly
      ? source.supportedDevices.filter((device) => device === 'DESKTOP')
      : [...source.supportedDevices],
    isFullscreenAllowed: runtime.isFullscreenAllowed,
    requiresKeyboard: runtime.isDesktopOnly,
    requiresWebGL: ENGINES_NEEDING_WEBGL.includes(engine),
    permissions: [...runtime.iframePermissions],
    sandboxFlags: [...runtime.sandboxFlags],
    isCrossOriginIsolated: runtime.isCrossOriginIsolated,
    capabilities: [...runtime.sdkCapabilities],
    loadingTimeoutSeconds: runtime.loadingTimeoutSeconds,
    minMemoryMb: runtime.minMemoryMb,
  };
}
