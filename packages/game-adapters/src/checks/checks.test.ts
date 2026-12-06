import type { GameType } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  checkDevice,
  checkKeyboard,
  checkOnline,
  checkOrientation,
  checkWebAssembly,
  checkWebGL,
  GAME_CHECKS,
  runChecks,
  UNSUPPORTED_REASONS,
  type GameRequirements,
} from './checks.js';
import type { BrowserEnvironment } from './environment.js';

/** An HTML5 game that runs anywhere. */
const GAME: GameRequirements = {
  engine: 'HTML5',
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
  requiresKeyboard: false,
  requiresWebGL: false,
  orientation: 'ANY',
};

const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};

const PHONE: BrowserEnvironment = {
  ...DESKTOP,
  deviceType: 'PHONE',
  hasKeyboard: false,
  orientation: 'PORTRAIT',
};

const PASS = { outcome: 'pass' };

describe('the game checks', () => {
  it('pass a supported game on a capable browser', () => {
    expect(runChecks(GAME, DESKTOP)).toEqual(PASS);
    expect(runChecks(GAME, PHONE)).toEqual(PASS);
    const unity = { ...GAME, engine: 'UNITY_WEBGL', requiresWebGL: true } as const;
    expect(runChecks(unity, DESKTOP)).toEqual(PASS);
  });

  it('refuse a desktop-only game on a phone or a tablet', () => {
    const desktopOnly = { ...GAME, supportedDevices: ['DESKTOP'] } as const;
    for (const environment of [PHONE, { ...PHONE, deviceType: 'TABLET' } as const]) {
      expect(checkDevice(desktopOnly, environment)).toEqual({
        outcome: 'unsupported',
        reason: 'device-not-supported',
      });
    }
    expect(checkDevice(desktopOnly, DESKTOP)).toEqual(PASS);
  });

  it('refuse a game that needs a keyboard where there is none', () => {
    const needsKeys = { ...GAME, requiresKeyboard: true };
    expect(checkKeyboard(needsKeys, PHONE)).toEqual({
      outcome: 'unsupported',
      reason: 'needs-keyboard',
    });
    expect(checkKeyboard(needsKeys, DESKTOP)).toEqual(PASS);
    expect(checkKeyboard(GAME, PHONE)).toEqual(PASS);
  });

  it('refuse a WebGL game without WebGL, and allow WebGL 1 for it', () => {
    const webglGame = { ...GAME, requiresWebGL: true };
    expect(checkWebGL(webglGame, { ...DESKTOP, webgl: 'none' })).toEqual({
      outcome: 'unsupported',
      reason: 'no-webgl',
    });
    expect(checkWebGL(webglGame, { ...DESKTOP, webgl: 'webgl1' })).toEqual(PASS);
    expect(checkWebGL(GAME, { ...DESKTOP, webgl: 'none' })).toEqual(PASS);
  });

  it('refuse Unity without WebGL 2, even when the game does not say it needs WebGL', () => {
    const unity = { ...GAME, engine: 'UNITY_WEBGL', requiresWebGL: false } as const;
    for (const webgl of ['none', 'webgl1'] as const) {
      expect(checkWebGL(unity, { ...DESKTOP, webgl })).toEqual({
        outcome: 'unsupported',
        reason: 'no-webgl2',
      });
    }
    expect(checkWebGL(unity, DESKTOP)).toEqual(PASS);
  });

  it.each<[GameType, boolean]>([
    ['UNITY_WEBGL', true],
    ['GODOT', true],
    ['HTML5', false],
    ['PHASER', false],
    ['CONSTRUCT', false],
    ['PLAYCANVAS', false],
    ['THREEJS', false],
    ['EXTERNAL_IFRAME', false],
    ['CUSTOM', false],
  ])('needs WebAssembly for %s: %s', (engine, needsIt) => {
    const result = checkWebAssembly({ ...GAME, engine }, { ...DESKTOP, hasWebAssembly: false });
    expect(result).toEqual(needsIt ? { outcome: 'unsupported', reason: 'no-webassembly' } : PASS);
    expect(checkWebAssembly({ ...GAME, engine }, DESKTOP)).toEqual(PASS);
  });

  it('refuse to start offline', () => {
    expect(checkOnline(GAME, { ...DESKTOP, isOnline: false })).toEqual({
      outcome: 'unsupported',
      reason: 'offline',
    });
    expect(checkOnline(GAME, DESKTOP)).toEqual(PASS);
  });

  it('ask to rotate a phone held the wrong way, and only a phone', () => {
    const landscapeGame = { ...GAME, orientation: 'LANDSCAPE' } as const;
    const portraitGame = { ...GAME, orientation: 'PORTRAIT' } as const;
    const rotate = { outcome: 'rotate' };

    expect(checkOrientation(landscapeGame, PHONE)).toEqual(rotate);
    expect(checkOrientation(portraitGame, { ...PHONE, orientation: 'LANDSCAPE' })).toEqual(rotate);
    expect(checkOrientation(landscapeGame, { ...PHONE, orientation: 'LANDSCAPE' })).toEqual(PASS);
    expect(checkOrientation(portraitGame, PHONE)).toEqual(PASS);
    expect(checkOrientation(GAME, PHONE)).toEqual(PASS);
    // A tablet or a desktop window held "the wrong way" still plays, letterboxed.
    expect(checkOrientation(landscapeGame, { ...PHONE, deviceType: 'TABLET' })).toEqual(PASS);
    expect(checkOrientation(landscapeGame, { ...DESKTOP, orientation: 'PORTRAIT' })).toEqual(PASS);
  });

  it('report what cannot change before being offline, and both before rotating', () => {
    const fussy = {
      ...GAME,
      supportedDevices: ['DESKTOP'],
      requiresKeyboard: true,
      orientation: 'LANDSCAPE',
    } as const;
    const offlinePhone = { ...PHONE, isOnline: false };
    expect(runChecks(fussy, offlinePhone)).toMatchObject({ reason: 'device-not-supported' });
    expect(runChecks({ ...fussy, supportedDevices: ['PHONE'] }, offlinePhone)).toMatchObject({
      reason: 'needs-keyboard',
    });
    const anyKeys = { ...fussy, supportedDevices: ['PHONE'], requiresKeyboard: false } as const;
    expect(runChecks(anyKeys, offlinePhone)).toMatchObject({ reason: 'offline' });
    expect(runChecks(anyKeys, PHONE)).toEqual({ outcome: 'rotate' });
  });

  it('run in the documented order', () => {
    expect(GAME_CHECKS).toEqual([
      checkDevice,
      checkKeyboard,
      checkWebGL,
      checkWebAssembly,
      checkOnline,
      checkOrientation,
    ]);
  });

  it('have one reason code per way to fail', () => {
    expect(UNSUPPORTED_REASONS).toEqual([
      'device-not-supported',
      'needs-keyboard',
      'no-webgl',
      'no-webgl2',
      'no-webassembly',
      'offline',
    ]);
  });
});
