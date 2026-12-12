import type { GameType } from '@zappyo/validation';

/**
 * The engine names the panel shows for `GameType` (kyp/adminpanel/ui-ux.md section 6). Shared by the games
 * and the game builds features. A `Record` makes TypeScript refuse a missing value.
 */
export const GAME_TYPE_LABELS: Record<GameType, string> = {
  UNITY_WEBGL: 'Unity WebGL',
  HTML5: 'HTML5',
  PHASER: 'Phaser',
  GODOT: 'Godot',
  CONSTRUCT: 'Construct',
  PLAYCANVAS: 'PlayCanvas',
  THREEJS: 'Three.js',
  EXTERNAL_IFRAME: 'External URL',
  CUSTOM: 'Custom',
};
