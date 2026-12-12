import { describe, expect, it } from 'vitest';

import { commonGamePlay, engineOf, type PlaySettingsSource } from './game-play.js';

const SOURCE: PlaySettingsSource = {
  gameKey: 'g7k2m9xq4',
  gameType: 'PHASER',
  integrationMethod: 'ZIP_UPLOAD',
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
  runtime: {
    aspectRatio: '4:3',
    orientation: 'LANDSCAPE',
    isFullscreenAllowed: false,
    isDesktopOnly: false,
    loadingTimeoutSeconds: 90,
    iframePermissions: ['CAMERA'],
    sandboxFlags: ['allow-popups'],
    isCrossOriginIsolated: true,
    sdkCapabilities: ['LIFECYCLE', 'PROGRESS'],
    minMemoryMb: 256,
  },
};

describe('the player settings of a game', () => {
  it('plays a game whose type was never detected as its method usually is', () => {
    expect(engineOf(null, 'ZIP_UPLOAD')).toBe('HTML5');
    expect(engineOf(null, 'FOLDER_UPLOAD')).toBe('HTML5');
    expect(engineOf(null, 'CUSTOM')).toBe('CUSTOM');
    expect(engineOf(null, 'EXTERNAL_URL')).toBe('EXTERNAL_IFRAME');
    expect(engineOf('GODOT', 'ZIP_UPLOAD')).toBe('GODOT');
  });

  it('copies the runtime configuration the player reads', () => {
    expect(commonGamePlay(SOURCE)).toEqual({
      gameKey: 'g7k2m9xq4',
      engine: 'PHASER',
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
      isFullscreenAllowed: false,
      requiresKeyboard: false,
      requiresWebGL: false,
      permissions: ['CAMERA'],
      sandboxFlags: ['allow-popups'],
      isCrossOriginIsolated: true,
      capabilities: ['LIFECYCLE', 'PROGRESS'],
      loadingTimeoutSeconds: 90,
      minMemoryMb: 256,
    });
  });

  it('keeps a desktop-only game to desktops and asks for a keyboard', () => {
    const play = commonGamePlay({ ...SOURCE, runtime: { ...SOURCE.runtime, isDesktopOnly: true } });
    expect(play.supportedDevices).toEqual(['DESKTOP']);
    expect(play.requiresKeyboard).toBe(true);
  });

  it.each([
    ['UNITY_WEBGL', true],
    ['GODOT', true],
    ['PLAYCANVAS', true],
    ['THREEJS', true],
    ['HTML5', false],
    ['PHASER', false],
  ] as const)('%s needs WebGL: %s', (gameType, needsWebGL) => {
    expect(commonGamePlay({ ...SOURCE, gameType }).requiresWebGL).toBe(needsWebGL);
  });
});
