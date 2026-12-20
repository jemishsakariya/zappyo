/**
 * The Three.js and PlayCanvas sample games (`tests/fixtures/samples/`, P2-PL-02): small games of ours, with
 * the engine copied in from its npm package (both MIT), the way a developer ships it. The Godot sample needs
 * a download and an export, so it is made apart (`godot-sample.ts`). The threaded test game has no engine.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import type { ZipEntry } from './zip-writer.js';

/** The package folder: the same from `src/` and from `dist/`. */
const PACKAGE_FOLDER = resolve(import.meta.dirname, '..');

/** The samples' own files (the games and the Godot project). */
export const SAMPLES_FOLDER = join(PACKAGE_FOLDER, 'samples');

/** The sample games made from an npm engine, and the engine files each copies into `lib/`. */
const NPM_SAMPLES = {
  'threejs-cubes': [
    { from: 'three/build/three.module.js', to: 'lib/three.module.js' },
    { from: 'three/build/three.core.js', to: 'lib/three.core.js' },
  ],
  'playcanvas-orbs': [{ from: 'playcanvas/build/playcanvas.min.js', to: 'lib/playcanvas.min.js' }],
} as const;

export type NpmSampleName = keyof typeof NPM_SAMPLES;

/** Every file of a folder, paths relative to it with `/`, in a stable order. */
export function folderFiles(folder: string): ZipEntry[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => ({
      path: relative(folder, path).split(sep).join('/'),
      data: readFileSync(path),
    }));
}

/** The sample game's files with its engine copied in. */
export function npmSampleFiles(name: NpmSampleName): ZipEntry[] {
  const engine = NPM_SAMPLES[name].map(({ from, to }) => ({
    path: to,
    data: readFileSync(join(PACKAGE_FOLDER, 'node_modules', from)),
  }));
  return [...folderFiles(join(SAMPLES_FOLDER, name)), ...engine];
}

/**
 * The threaded test game (`samples/threaded-worker`, P8-FE-12): a page and a worker of ours that share
 * memory through `SharedArrayBuffer` and `Atomics`, for the cross-origin isolation tests. No engine.
 */
export function threadedSampleFiles(): ZipEntry[] {
  return folderFiles(join(SAMPLES_FOLDER, 'threaded-worker'));
}
