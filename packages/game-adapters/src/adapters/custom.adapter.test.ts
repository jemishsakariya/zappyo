import { describe, expect, it } from 'vitest';

import type { BrowserEnvironment } from '../checks/environment.js';
import type { HostedPlayableGame } from '../types.js';
import { PRODUCTION, SAMPLE_EXTERNAL_GAME, SAMPLE_GAME } from './adapter.test-helpers.js';
import { customAdapter } from './custom.adapter.js';
import { attachFrame, buildHostedFrame } from './hosted-html5.adapter.js';

const CUSTOM_GAME: HostedPlayableGame = {
  ...SAMPLE_GAME,
  integrationMethod: 'CUSTOM',
  entryPoint: 'build/start.html',
  runtimeParameters: { level: '2', name: 'Ann & Bob' },
  orientation: 'LANDSCAPE',
  sandboxFlags: ['allow-forms'],
  permissions: ['MOTION_SENSORS'],
};

const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};

describe('customAdapter', () => {
  it('handles games with the custom method or the custom game type', () => {
    expect(customAdapter.canHandle(CUSTOM_GAME)).toBe(true);
    expect(customAdapter.canHandle({ ...SAMPLE_GAME, engine: 'CUSTOM' })).toBe(true);
    expect(customAdapter.canHandle(SAMPLE_GAME)).toBe(false);
    expect(customAdapter.canHandle({ ...SAMPLE_GAME, engine: 'UNITY_WEBGL' })).toBe(false);
    expect(customAdapter.canHandle(SAMPLE_EXTERNAL_GAME)).toBe(false);
  });

  it('runs the shared checks and gives no warnings', () => {
    expect(customAdapter.checkSupport(CUSTOM_GAME, DESKTOP)).toEqual({ outcome: 'pass' });
    expect(
      customAdapter.checkSupport(
        { ...CUSTOM_GAME, requiresKeyboard: true },
        {
          ...DESKTOP,
          deviceType: 'TABLET',
          hasKeyboard: false,
        },
      ),
    ).toEqual({ outcome: 'unsupported', reason: 'needs-keyboard' });
    expect(customAdapter.warnings(CUSTOM_GAME, DESKTOP)).toEqual([]);
  });

  it('loads with exactly the configured options', () => {
    expect(customAdapter.buildFrame).toBe(buildHostedFrame);
    expect(customAdapter.buildFrame(CUSTOM_GAME, PRODUCTION)).toEqual({
      src: `https://g7k2m9xq4.play.zappyo.games/${CUSTOM_GAME.buildId}/build/start.html?level=2&name=Ann+%26+Bob`,
      title: 'Car Racing game',
      sandbox:
        'allow-scripts allow-same-origin allow-pointer-lock allow-orientation-lock allow-forms',
      allow: 'fullscreen; gamepad; autoplay; accelerometer; gyroscope',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
  });

  it('never lets the configuration add a forbidden or unknown token', () => {
    const forged: unknown = {
      ...CUSTOM_GAME,
      sandboxFlags: ['allow-top-navigation', 'allow-popups-to-escape-sandbox', 'allow-modals', 'x'],
      permissions: ['GEOLOCATION', 'payment'],
    };
    const spec: unknown = Reflect.apply(customAdapter.buildFrame, undefined, [forged, PRODUCTION]);
    expect(spec).toEqual(
      expect.objectContaining({
        sandbox: 'allow-scripts allow-same-origin allow-pointer-lock allow-orientation-lock',
        allow: 'fullscreen; gamepad; autoplay',
      }),
    );
  });

  it('loads like any hosted build', () => {
    expect(customAdapter.attach).toBe(attachFrame);
  });
});
