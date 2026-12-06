/**
 * Every engine detector, in the order ties are broken: when two engines match with the same confidence, the
 * one listed first wins. A new engine is a new file in `detectors/` and one line here. The HTML5 fallback
 * stays last.
 */
import { constructDetector } from './detectors/construct.js';
import { godotDetector } from './detectors/godot.js';
import { html5Detector } from './detectors/html5.js';
import { phaserDetector } from './detectors/phaser.js';
import { playcanvasDetector } from './detectors/playcanvas.js';
import { threejsDetector } from './detectors/threejs.js';
import { unityDetector } from './detectors/unity.js';
import type { EngineDetector } from './types.js';

export const ENGINE_DETECTORS: readonly EngineDetector[] = [
  unityDetector,
  godotDetector,
  constructDetector,
  playcanvasDetector,
  phaserDetector,
  threejsDetector,
  html5Detector,
];
