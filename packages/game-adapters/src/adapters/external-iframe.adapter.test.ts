import { describe, expect, it } from 'vitest';

import type { BrowserEnvironment } from '../checks/environment.js';
import { buildExternalFrameSpec } from '../frame/frame-builder.js';
import {
  fakePage,
  gameMessage,
  PRODUCTION,
  SAMPLE_EXTERNAL_GAME,
  SAMPLE_GAME,
} from './adapter.test-helpers.js';
import { externalIframeAdapter } from './external-iframe.adapter.js';
import { attachFrame } from './hosted-html5.adapter.js';

const DESKTOP: BrowserEnvironment = {
  deviceType: 'DESKTOP',
  hasKeyboard: true,
  webgl: 'webgl2',
  hasWebAssembly: true,
  orientation: 'LANDSCAPE',
  isOnline: true,
};

describe('externalIframeAdapter', () => {
  it('handles external games, whatever their engine', () => {
    expect(externalIframeAdapter.canHandle(SAMPLE_EXTERNAL_GAME)).toBe(true);
    expect(externalIframeAdapter.canHandle({ ...SAMPLE_EXTERNAL_GAME, engine: 'PHASER' })).toBe(
      true,
    );
    expect(externalIframeAdapter.canHandle(SAMPLE_GAME)).toBe(false);
    expect(externalIframeAdapter.canHandle({ ...SAMPLE_GAME, engine: 'UNITY_WEBGL' })).toBe(false);
  });

  it('runs the shared checks and gives no warnings', () => {
    expect(externalIframeAdapter.checkSupport(SAMPLE_EXTERNAL_GAME, DESKTOP)).toEqual({
      outcome: 'pass',
    });
    expect(
      externalIframeAdapter.checkSupport(SAMPLE_EXTERNAL_GAME, { ...DESKTOP, isOnline: false }),
    ).toEqual({ outcome: 'unsupported', reason: 'offline' });
    expect(externalIframeAdapter.warnings(SAMPLE_EXTERNAL_GAME, DESKTOP)).toEqual([]);
  });

  it('frames the external address with the shared attributes', () => {
    const spec = externalIframeAdapter.buildFrame(SAMPLE_EXTERNAL_GAME, PRODUCTION);
    expect(spec).toEqual(buildExternalFrameSpec(SAMPLE_EXTERNAL_GAME, PRODUCTION));
    expect(spec.src).toBe('https://games.example.com/car-racing/play?lang=en');
    expect(spec.sandbox).toBe('allow-scripts allow-same-origin allow-pointer-lock');
  });

  it('refuses an address that is not https', () => {
    expect(() =>
      externalIframeAdapter.buildFrame(
        { ...SAMPLE_EXTERNAL_GAME, externalUrl: 'http://games.example.com/play' },
        PRODUCTION,
      ),
    ).toThrow(expect.objectContaining({ name: 'FrameBuildError', code: 'invalid-external-url' }));
  });

  it('refuses an uploaded build marked with the external engine', () => {
    const uploaded = { ...SAMPLE_GAME, engine: 'EXTERNAL_IFRAME' } as const;
    expect(externalIframeAdapter.canHandle(uploaded)).toBe(true);
    expect(() => externalIframeAdapter.buildFrame(uploaded, PRODUCTION)).toThrow(
      expect.objectContaining({ name: 'FrameBuildError', code: 'not-external' }),
    );
  });

  it("expects messages from the external site's origin", () => {
    const page = fakePage();
    const received: string[] = [];
    const dropped: string[] = [];
    externalIframeAdapter.attach(
      {
        game: SAMPLE_EXTERNAL_GAME,
        frame: page.frame,
        frameSpec: externalIframeAdapter.buildFrame(SAMPLE_EXTERNAL_GAME, PRODUCTION),
        host: page.host,
      },
      {
        onProgress: () => undefined,
        onReady: () => received.push('ready'),
        onFatalError: () => undefined,
        onMessage: (message) => received.push(message.type),
        onDrop: (reason) => dropped.push(reason),
      },
    );
    const hello = gameMessage('sdk_hello', { sdkVersion: '1.0.0' });
    page.post(hello, 'https://g7k2m9xq4.play.zappyo.games');
    page.post(hello, 'https://games.example.com');
    expect(dropped).toEqual(['wrong-origin']);
    expect(received).toEqual(['sdk_hello']);
    expect(page.posted.map((entry) => entry.targetOrigin)).toEqual(['https://games.example.com']);
  });

  it('is ready at load like any game without the SDK', () => {
    expect(externalIframeAdapter.attach).toBe(attachFrame);
  });
});
