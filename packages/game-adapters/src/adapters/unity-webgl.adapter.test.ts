import { describe, expect, it } from 'vitest';

import type { BrowserEnvironment } from '../checks/environment.js';
import { buildFrameSpec } from '../frame/frame-builder.js';
import { LOAD_WARNINGS, type PlayableGame } from '../types.js';
import { PRODUCTION, SAMPLE_EXTERNAL_GAME, SAMPLE_GAME } from './adapter.test-helpers.js';
import { attachFrame, buildHostedFrame } from './hosted-html5.adapter.js';
import { LARGE_UNITY_BUILD_MB, unityWebglAdapter } from './unity-webgl.adapter.js';

const UNITY_GAME: PlayableGame = { ...SAMPLE_GAME, engine: 'UNITY_WEBGL', minMemoryMb: 40 };

const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};
const PHONE: BrowserEnvironment = { ...DESKTOP, deviceType: 'PHONE', hasKeyboard: false };

describe('unityWebglAdapter', () => {
  it('handles only uploaded Unity builds', () => {
    expect(unityWebglAdapter.canHandle(UNITY_GAME)).toBe(true);
    expect(unityWebglAdapter.canHandle({ ...UNITY_GAME, integrationMethod: 'FOLDER_UPLOAD' })).toBe(
      true,
    );
    for (const engine of ['HTML5', 'PHASER', 'GODOT', 'EXTERNAL_IFRAME', 'CUSTOM'] as const) {
      expect(unityWebglAdapter.canHandle({ ...UNITY_GAME, engine })).toBe(false);
    }
    expect(unityWebglAdapter.canHandle({ ...SAMPLE_EXTERNAL_GAME, engine: 'UNITY_WEBGL' })).toBe(
      false,
    );
    expect(unityWebglAdapter.canHandle({ ...UNITY_GAME, integrationMethod: 'CUSTOM' })).toBe(false);
  });

  it('refuses a browser without WebGL 2, even when the game does not say it needs WebGL', () => {
    expect(unityWebglAdapter.checkSupport(UNITY_GAME, DESKTOP)).toEqual({ outcome: 'pass' });
    expect(
      unityWebglAdapter.checkSupport(
        { ...UNITY_GAME, requiresWebGL: false },
        { ...DESKTOP, webgl: 'webgl1' },
      ),
    ).toEqual({ outcome: 'unsupported', reason: 'no-webgl2' });
  });

  it('refuses a browser without WebAssembly', () => {
    expect(
      unityWebglAdapter.checkSupport(UNITY_GAME, { ...DESKTOP, hasWebAssembly: false }),
    ).toEqual({
      outcome: 'unsupported',
      reason: 'no-webassembly',
    });
  });

  it('warns about a large build on a phone only', () => {
    const large = { ...UNITY_GAME, minMemoryMb: LARGE_UNITY_BUILD_MB };
    expect(unityWebglAdapter.warnings(large, PHONE)).toEqual(['large-build-on-phone']);
    expect(LOAD_WARNINGS).toContain('large-build-on-phone');
    expect(
      unityWebglAdapter.warnings({ ...large, minMemoryMb: LARGE_UNITY_BUILD_MB - 1 }, PHONE),
    ).toEqual([]);
    expect(unityWebglAdapter.warnings({ ...large, minMemoryMb: null }, PHONE)).toEqual([]);
    expect(unityWebglAdapter.warnings(large, DESKTOP)).toEqual([]);
    expect(unityWebglAdapter.warnings(large, { ...PHONE, deviceType: 'TABLET' })).toEqual([]);
  });

  it('counts a build of 100 MB or more as large', () => {
    expect(unityWebglAdapter.warnings({ ...UNITY_GAME, minMemoryMb: 100 }, PHONE)).toEqual([
      'large-build-on-phone',
    ]);
    expect(unityWebglAdapter.warnings({ ...UNITY_GAME, minMemoryMb: 99 }, PHONE)).toEqual([]);
  });

  it('builds the frame with the frame builder', () => {
    expect(unityWebglAdapter.buildFrame).toBe(buildHostedFrame);
    expect(unityWebglAdapter.buildFrame(UNITY_GAME, PRODUCTION)).toEqual(
      buildFrameSpec(UNITY_GAME, PRODUCTION),
    );
  });

  it('allows cross-origin isolation only when the runtime config turns it on', () => {
    const allowed = (game: PlayableGame) =>
      unityWebglAdapter.buildFrame(game, PRODUCTION).allow.split('; ');
    expect(allowed(UNITY_GAME)).not.toContain('cross-origin-isolated');
    expect(allowed({ ...UNITY_GAME, isCrossOriginIsolated: true })).toContain(
      'cross-origin-isolated',
    );
  });

  it('loads like any hosted build', () => {
    expect(unityWebglAdapter.attach).toBe(attachFrame);
  });
});
