import { describe, expect, it } from 'vitest';

import { detectEngine } from './detect-engine.js';
import { constructDetector } from './detectors/construct.js';
import { godotDetector } from './detectors/godot.js';
import { html5Detector } from './detectors/html5.js';
import { phaserDetector } from './detectors/phaser.js';
import { playcanvasDetector } from './detectors/playcanvas.js';
import { threejsDetector } from './detectors/threejs.js';
import { unityDetector } from './detectors/unity.js';
import { ENGINE_DETECTORS } from './registry.js';
import type { BuildView, EngineDetector } from './types.js';

/** A build as the detectors see it. Scripts are given as `{ path: text }`. */
function view(
  paths: string[],
  entryHtml: string | null = '<canvas></canvas>',
  scripts: Record<string, string> = {},
): BuildView {
  return {
    paths: [...paths, ...Object.keys(scripts)],
    entryHtml,
    scripts: Object.entries(scripts).map(([path, text]) => ({ path, text })),
  };
}

/** The minimal fixture game, as the detectors see it. */
const PLAIN_GAME = view(
  ['index.html', 'img/logo.png'],
  '<canvas id="game"></canvas><script src="js/game.js"></script>',
  {
    'js/game.js': 'const canvas = document.getElementById("game"); requestAnimationFrame(frame);',
  },
);

describe('the Unity detector', () => {
  it('is HIGH for a current WebGL export', () => {
    const build = view(
      [
        'index.html',
        'Build/web.loader.js',
        'Build/web.framework.js.br',
        'Build/web.wasm.br',
        'Build/web.data.br',
        'TemplateData/style.css',
      ],
      '<script>createUnityInstance(canvas, config)</script>',
    );
    expect(unityDetector.detect(build)).toEqual({
      gameType: 'UNITY_WEBGL',
      confidence: 'HIGH',
      evidence: [
        'Build/web.loader.js is a Unity loader.',
        'The entry page starts a Unity instance.',
        'Build/web.framework.js.br is a Unity framework file.',
        'Build/web.wasm.br is WebAssembly in a Build folder.',
        'Build/web.data.br is a data file in a Build folder.',
        "TemplateData/ is Unity's page template folder.",
      ],
    });
  });

  it('is HIGH for an older export with UnityLoader.js', () => {
    const build = view(
      ['index.html', 'Build/UnityLoader.js', 'Build/game.json', 'Build/game.data.unityweb'],
      '<script>UnityLoader.instantiate("unityContainer", "Build/game.json")</script>',
    );
    expect(unityDetector.detect(build)).toMatchObject({
      confidence: 'HIGH',
      evidence: [
        'Build/UnityLoader.js is the older Unity loader.',
        'The entry page starts a Unity instance.',
        'Build/game.data.unityweb is a data file in a Build folder.',
      ],
    });
  });

  it('is MEDIUM with only the loader and LOW with only Build files', () => {
    expect(unityDetector.detect(view(['Build/a.loader.js']))?.confidence).toBe('MEDIUM');
    expect(unityDetector.detect(view(['Build/a.wasm.gz', 'Build/a.data.gz']))?.confidence).toBe(
      'LOW',
    );
    expect(
      unityDetector.detect(view(['Build/a.framework.js', 'game/TemplateData/x.png'])),
    ).toMatchObject({
      confidence: 'LOW',
      evidence: [
        'Build/a.framework.js is a Unity framework file.',
        "game/TemplateData/ is Unity's page template folder.",
      ],
    });
  });

  it('only counts loader, framework, wasm and data files inside a Build folder', () => {
    expect(unityDetector.detect(view(['a.loader.js', 'web.wasm', 'web.data']))).toBeNull();
    expect(unityDetector.detect(view(['Build/sub/a.loader.js']))).toBeNull();
    expect(unityDetector.detect(view(['MyBuild/a.wasm', 'MyBuild/a.data']))).toBeNull();
    expect(unityDetector.detect(view(['Build/a.wasm', 'MyTemplateData/x.png']))).toBeNull();
    expect(unityDetector.detect(view(['Build/a.wasm.zip', 'Build/a.data.zip']))).toBeNull();
  });

  it('does not match a plain game', () => {
    expect(unityDetector.detect(PLAIN_GAME)).toBeNull();
    expect(unityDetector.detect(view(['index.html'], null))).toBeNull();
  });
});

describe('the Godot detector', () => {
  it('is HIGH for a web export', () => {
    const build = view(
      ['index.html', 'index.js', 'index.wasm', 'index.pck'],
      '<script>const engine = new Engine(GODOT_CONFIG);</script>',
    );
    expect(godotDetector.detect(build)).toEqual({
      gameType: 'GODOT',
      confidence: 'HIGH',
      evidence: [
        'index.pck is a Godot game pack.',
        'The entry page starts a Godot engine.',
        'index.wasm is the WebAssembly engine beside the game pack.',
      ],
    });
  });

  it('is MEDIUM with a pack alone, and needs the wasm beside the pack', () => {
    expect(godotDetector.detect(view(['game.pck', 'other.wasm']))?.confidence).toBe('MEDIUM');
    expect(godotDetector.detect(view(['game.pck', 'game.wasm']))?.confidence).toBe('HIGH');
  });

  it('does not match a plain game', () => {
    expect(godotDetector.detect(PLAIN_GAME)).toBeNull();
  });
});

describe('the Construct detector', () => {
  it('is HIGH for a Construct 3 export and MEDIUM for the runtime alone', () => {
    expect(
      constructDetector.detect(
        view(['index.html', 'scripts/c3runtime.js', 'data.json', 'appmanifest.json']),
      ),
    ).toEqual({
      gameType: 'CONSTRUCT',
      confidence: 'HIGH',
      evidence: [
        'scripts/c3runtime.js is the Construct runtime.',
        'data.json holds Construct project data.',
        'appmanifest.json is a Construct app manifest.',
      ],
    });
    expect(constructDetector.detect(view(['c2runtime.js']))?.confidence).toBe('MEDIUM');
  });

  it('is LOW for the two data files without the runtime', () => {
    expect(constructDetector.detect(view(['data.json', 'appmanifest.json']))?.confidence).toBe(
      'LOW',
    );
    expect(constructDetector.detect(view(['data.json']))).toBeNull();
  });
});

describe('the PlayCanvas detector', () => {
  it('is HIGH for an export', () => {
    expect(
      playcanvasDetector.detect(
        view([
          'index.html',
          'playcanvas-stable.min.js',
          '__start__.js',
          '__settings__.js',
          'config.json',
        ]),
      ),
    ).toEqual({
      gameType: 'PLAYCANVAS',
      confidence: 'HIGH',
      evidence: [
        'playcanvas-stable.min.js is the PlayCanvas engine.',
        '__start__.js is the PlayCanvas start script.',
        '__settings__.js holds PlayCanvas settings.',
        'config.json may be a PlayCanvas config.',
      ],
    });
  });

  it('is not fooled by a config.json alone', () => {
    expect(playcanvasDetector.detect(view(['config.json']))).toBeNull();
    expect(playcanvasDetector.detect(view(['__start__.js']))?.confidence).toBe('MEDIUM');
  });
});

describe('the Phaser detector', () => {
  it('is HIGH for the library file and a game made with it', () => {
    expect(
      phaserDetector.detect(
        view(['index.html', 'lib/phaser.min.js'], null, {
          'js/main.js': 'const game = new Phaser.Game(config);',
        }),
      ),
    ).toEqual({
      gameType: 'PHASER',
      confidence: 'HIGH',
      evidence: ['lib/phaser.min.js is the Phaser library.', 'js/main.js makes a Phaser game.'],
    });
  });

  it('finds the banner in a bundle and the game call in the entry page', () => {
    expect(
      phaserDetector.detect(
        view(['index.html'], '<script>new Phaser.Game({})</script>', {
          'bundle.js': "console.log('%c Phaser v3.80.1 (WebGL)');",
        }),
      ),
    ).toMatchObject({
      confidence: 'HIGH',
      evidence: [
        'bundle.js holds the Phaser version banner.',
        'the entry page makes a Phaser game.',
      ],
    });
    expect(
      phaserDetector.detect(view([], null, { 'b.js': "var v = 'Phaser v' + VERSION;" }))
        ?.confidence,
    ).toBe('MEDIUM');
  });

  it('does not take the word Phaser alone for the library', () => {
    expect(
      phaserDetector.detect(view([], null, { 'story.js': 'The Phaser was set to stun.' })),
    ).toBeNull();
    expect(phaserDetector.detect(view([], '<script>new Phaser.Game()</script>'))).toBeNull();
  });
});

describe('the Three.js detector', () => {
  it('is HIGH for the library and a renderer made with it', () => {
    expect(
      threejsDetector.detect(
        view(['index.html', 'vendor/three.module.min.js'], null, {
          'main.js': 'const r = new THREE.WebGLRenderer({ antialias: true });',
        }),
      ),
    ).toEqual({
      gameType: 'THREEJS',
      confidence: 'HIGH',
      evidence: [
        'vendor/three.module.min.js is the Three.js library.',
        'main.js makes a Three.js renderer.',
      ],
    });
  });

  it('finds the licence banner in a bundle', () => {
    expect(
      threejsDetector.detect(
        view([], null, { 'app.js': '/** @license Copyright 2010-2024 Three.js Authors */' }),
      ),
    ).toMatchObject({
      confidence: 'MEDIUM',
      evidence: ['app.js holds the Three.js licence banner.'],
    });
  });

  it('does not take any file starting with "three" for the library', () => {
    expect(threejsDetector.detect(view(['threes-company.js', 'three-levels.js']))).toBeNull();
    expect(threejsDetector.detect(view(['three.js']))?.confidence).toBe('MEDIUM');
  });
});

describe('the HTML5 fallback', () => {
  it('matches LOW whenever there is an entry page', () => {
    expect(html5Detector.detect(PLAIN_GAME)).toEqual({
      gameType: 'HTML5',
      confidence: 'LOW',
      evidence: ['No engine signature was found, so the entry page runs as a plain HTML5 game.'],
    });
    expect(html5Detector.detect(view(['a.png'], null))).toBeNull();
  });
});

describe('detectEngine', () => {
  it('calls a plain game HTML5', () => {
    expect(detectEngine(PLAIN_GAME)?.gameType).toBe('HTML5');
  });

  it('prefers any engine match to the fallback, even a LOW one', () => {
    expect(detectEngine(view(['index.html', 'data.json', 'appmanifest.json']))?.gameType).toBe(
      'CONSTRUCT',
    );
  });

  it('takes the highest confidence, then the first in the registry', () => {
    const both = view(['phaser.js', 'three.js', '__start__.js', '__settings__.js']);
    expect(detectEngine(both)?.gameType).toBe('PLAYCANVAS');
    expect(detectEngine(view(['phaser.js', 'three.js']))?.gameType).toBe('PHASER');
    const first: EngineDetector = {
      gameType: 'CUSTOM',
      detect: () => ({ gameType: 'CUSTOM', confidence: 'MEDIUM', evidence: [] }),
    };
    const second: EngineDetector = {
      gameType: 'GODOT',
      detect: () => ({ gameType: 'GODOT', confidence: 'MEDIUM', evidence: [] }),
    };
    expect(detectEngine(PLAIN_GAME, [first, second])?.gameType).toBe('CUSTOM');
    expect(detectEngine(PLAIN_GAME, [second, first])?.gameType).toBe('GODOT');
  });

  it('finds nothing in a build without an entry page or an engine', () => {
    expect(detectEngine(view(['notes.txt'], null))).toBeNull();
  });

  it('has one detector per engine, with the fallback last', () => {
    expect(ENGINE_DETECTORS.map((detector) => detector.gameType)).toEqual([
      'UNITY_WEBGL',
      'GODOT',
      'CONSTRUCT',
      'PLAYCANVAS',
      'PHASER',
      'THREEJS',
      'HTML5',
    ]);
  });
});
