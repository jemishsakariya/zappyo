import { describe, expect, it } from 'vitest';

import {
  aspectRatioOf,
  loadsZappyoSdk,
  memoryHintMb,
  needsCrossOriginIsolation,
  suggestAspectRatio,
} from './configure.js';

const MIB = 1024 * 1024;

describe('aspectRatioOf', () => {
  it('reduces a size to its simplest ratio', () => {
    expect(aspectRatioOf(1920, 1080)).toBe('16:9');
    expect(aspectRatioOf(800, 600)).toBe('4:3');
    expect(aspectRatioOf(500, 500)).toBe('1:1');
    expect(aspectRatioOf(1080, 1920)).toBe('9:16');
    expect(aspectRatioOf(990, 10)).toBe('99:1');
  });

  it('uses the nearest common shape when the exact ratio has a number above 99', () => {
    expect(aspectRatioOf(1366, 768)).toBe('16:9');
    expect(aspectRatioOf(1023, 768)).toBe('4:3');
  });

  it('gives null for a shape far from every common one, or a size of zero', () => {
    expect(aspectRatioOf(1000, 101)).toBeNull();
    expect(aspectRatioOf(0, 600)).toBeNull();
    expect(aspectRatioOf(800, 0)).toBeNull();
  });

  it('allows 3% around a common shape and no more', () => {
    // 16:9 is 1.7778; 1.83 is 2.9% away, 1.84 is 3.5% away.
    expect(aspectRatioOf(1830, 1000)).toBe('16:9');
    expect(aspectRatioOf(1841, 1000)).toBeNull();
  });
});

describe('suggestAspectRatio', () => {
  it('reads the first canvas with both sizes', () => {
    expect(suggestAspectRatio('<body><canvas id="c" width="960" height="600"></canvas>')).toBe(
      '8:5',
    );
    expect(suggestAspectRatio("<CANVAS height='480' width=640>")).toBe('4:3');
    expect(
      suggestAspectRatio(
        '<canvas width="800" height="600"></canvas><canvas width="100" height="100">',
      ),
    ).toBe('4:3');
  });

  it('gives null without a canvas, without both sizes, or without a page', () => {
    expect(suggestAspectRatio('<div width="800" height="600"></div>')).toBeNull();
    expect(suggestAspectRatio('<canvas width="800"></canvas>')).toBeNull();
    expect(suggestAspectRatio('<canvas style="width: 100%"></canvas>')).toBeNull();
    expect(suggestAspectRatio(null)).toBeNull();
  });

  it('does not take sizes from a longer attribute name', () => {
    expect(suggestAspectRatio('<canvas data-width="800" data-height="600">')).toBeNull();
  });
});

describe('memoryHintMb', () => {
  const unity = [
    { path: 'Build/game.data.br', sizeBytes: 30 * MIB },
    { path: 'Build/game.wasm.gz', sizeBytes: 10 * MIB + 1 },
    { path: 'Build/game.framework.js', sizeBytes: 5 * MIB },
    { path: 'index.html', sizeBytes: 1_000 },
  ];

  it('adds up the Unity data and wasm files, rounded up', () => {
    expect(memoryHintMb('UNITY_WEBGL', unity)).toBe(41);
    expect(memoryHintMb('UNITY_WEBGL', [{ path: 'Build/a.data.unityweb', sizeBytes: MIB }])).toBe(
      1,
    );
    expect(memoryHintMb('UNITY_WEBGL', [{ path: 'Build/a.WASM', sizeBytes: 2 * MIB }])).toBe(2);
  });

  it('gives null for other engines, or for a Unity build without those files', () => {
    expect(memoryHintMb('GODOT', unity)).toBeNull();
    expect(memoryHintMb(null, unity)).toBeNull();
    expect(memoryHintMb('UNITY_WEBGL', [{ path: 'Build/a.wasm.map', sizeBytes: MIB }])).toBeNull();
    expect(memoryHintMb('UNITY_WEBGL', [])).toBeNull();
  });
});

describe('needsCrossOriginIsolation', () => {
  const view = { paths: [], entryHtml: '<html></html>', scripts: [] };

  it('looks for SharedArrayBuffer in the page and the scripts', () => {
    expect(needsCrossOriginIsolation(view)).toBe(false);
    expect(
      needsCrossOriginIsolation({
        ...view,
        entryHtml: '<script>new SharedArrayBuffer(8)</script>',
      }),
    ).toBe(true);
    expect(
      needsCrossOriginIsolation({
        ...view,
        scripts: [{ path: 'a.js', text: 'if (typeof SharedArrayBuffer !== "undefined") {}' }],
      }),
    ).toBe(true);
    expect(
      needsCrossOriginIsolation({
        ...view,
        entryHtml: null,
        scripts: [{ path: 'a.js', text: 'MySharedArrayBuffers' }],
      }),
    ).toBe(false);
  });
});

describe('loadsZappyoSdk', () => {
  const view = { paths: ['index.html', 'game.js'], entryHtml: '<html></html>', scripts: [] };

  it('finds the SDK script file in any folder, whatever its case', () => {
    expect(loadsZappyoSdk(view)).toBe(false);
    expect(loadsZappyoSdk({ ...view, paths: ['index.html', 'zappyo-sdk.js'] })).toBe(true);
    expect(loadsZappyoSdk({ ...view, paths: ['lib/vendor/Zappyo-SDK.js'] })).toBe(true);
  });

  it('finds the SDK bundled into the game code or the page', () => {
    expect(
      loadsZappyoSdk({ ...view, scripts: [{ path: 'game.js', text: 'post({type:"sdk_hello"})' }] }),
    ).toBe(true);
    expect(loadsZappyoSdk({ ...view, entryHtml: '<script>send("sdk_hello")</script>' })).toBe(true);
  });

  it('is not fooled by similar names', () => {
    expect(
      loadsZappyoSdk({
        paths: ['my-zappyo-sdk.js', 'zappyo-sdk.js.map', 'zappyo-sdk.js/readme.txt'],
        entryHtml: null,
        scripts: [{ path: 'game.js', text: 'const sdk_hello_world = 1; mysdk_hello();' }],
      }),
    ).toBe(false);
  });
});
