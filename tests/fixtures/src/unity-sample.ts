/**
 * The Unity WebGL sample build (decision 0023): Johannes Deml's "Unity WebGL Loading Test"
 * (github.com/JohannesDeml/UnityWebGL-LoadingTest, MIT), built by its own CI with Unity 6000.0.74f1 for WebGL 2
 * with Brotli compression and published on deml.io. Its build output holds Unity's engine runtime, which Unity
 * licenses to every developer to ship with a game; we only download it for tests and never commit it.
 *
 * The files are downloaded once per machine from the published build, exactly as the site serves them
 * (`curl` without `--compressed`, so the `.br` files stay Brotli), checked against the SHA-256 we recorded on
 * 2026-12-15, and zipped as Unity writes a build: `index.html` beside a `Build/` folder. The ZIP (about
 * 3.5 MB) is kept in the git-ignored `generated/unity/`.
 *
 * This build has no Gzip, uncompressed or decompression-fallback twin: those Unity builds still wait for the
 * owner (kyp/backend/game-pipeline.md section 15).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildOnce } from './build-once.js';
import { GENERATED_FOLDER } from './generate.js';
import { createZip, type ZipEntry } from './zip-writer.js';

export const UNITY_SAMPLE_VERSION = '6000.0.74f1';
const BUILD_URL = `https://deml.io/experiments/unity-webgl/${UNITY_SAMPLE_VERSION}-webgl2`;
const USER_AGENT = 'ZappyoFixtures/1.0';

/** Every file of the published build, with the SHA-256 recorded on 2026-12-15. */
const FILES: readonly { path: string; sha256: string }[] = [
  {
    path: 'index.html',
    sha256: '91950df95325ae3b3144a8970bed0a6860da3a3b49a83fb25b6067e7d1e71b22',
  },
  {
    path: 'debug-console.css',
    sha256: '6238bcc4308b9d2ab42e66487425f75efd9dc1731361d276721a77b3e5e0b32e',
  },
  {
    path: 'debug-console.js',
    sha256: '3d7d8d116420e67f467908c34e68e37aae966120953eee65f2a3d10c76b52246',
  },
  {
    path: 'logo.svg',
    sha256: 'c550798d309944b760571b9e754c825c597f66f52217b96435e00d4bb3dadbcf',
  },
  {
    path: 'Build/4b674935184f3baf6ea24c33ff80067f.loader.js',
    sha256: '4ead75e3b043114f7e5728c99d63be7f639162c6b336a8ef0da29e4b39cd04dd',
  },
  {
    path: 'Build/0d3fba1d906516edf1bce42e25d8a7db.framework.js.br',
    sha256: '824bcba2d29ce306df77600ef7ce5f4513f88e2351b622b2837cb4fce62e5ab9',
  },
  {
    path: 'Build/246e2c54cdd8a4fcce9015c52b6ce173.data.br',
    sha256: '19478a245c8b83a22db40c8face02189b6d36221dd35df02369d6152a9c15daa',
  },
  {
    path: 'Build/5f10207c26fad83d0cb6ce22539d9057.wasm.br',
    sha256: '8f244186d22822e4b9acee2acac12fc129470f9215ff442a626f8212838d7d17',
  },
];

/** The files of the sample, by kind, for tests that check what the pipeline made of each. */
export const UNITY_SAMPLE_FILES = {
  loader: 'Build/4b674935184f3baf6ea24c33ff80067f.loader.js',
  framework: 'Build/0d3fba1d906516edf1bce42e25d8a7db.framework.js.br',
  data: 'Build/246e2c54cdd8a4fcce9015c52b6ce173.data.br',
  wasm: 'Build/5f10207c26fad83d0cb6ce22539d9057.wasm.br',
  count: FILES.length,
} as const;

const UNITY_FOLDER = join(GENERATED_FOLDER, 'unity');

/** The path of `sample-unity-loading-test.zip`, downloaded and checked first if this machine lacks it. */
export function unitySamplePath(): string {
  // The name carries the version and the pinned hashes, so a changed pin is downloaded again.
  const pins = createHash('sha256')
    .update(FILES.map((file) => `${file.path} ${file.sha256}`).join('\n'))
    .digest('hex')
    .slice(0, 12);
  const name = `sample-unity-loading-test-${UNITY_SAMPLE_VERSION}-${pins}.zip`;
  return buildOnce(UNITY_FOLDER, join(UNITY_FOLDER, name), buildSample);
}

function buildSample(target: string): void {
  const entries: ZipEntry[] = FILES.map(({ path, sha256 }) => {
    const data = download(`${BUILD_URL}/${path}`);
    if (createHash('sha256').update(data).digest('hex') !== sha256) {
      throw new Error(
        `${BUILD_URL}/${path} does not match its recorded SHA-256: the published build changed. ` +
          'Pin the new files in tests/fixtures/src/unity-sample.ts after checking them.',
      );
    }
    // Brotli files gain nothing from deflate.
    return { path, data, method: path.endsWith('.br') ? 'store' : 'deflate' };
  });
  writeFileSync(`${target}.tmp`, createZip(entries));
  renameSync(`${target}.tmp`, target);
}

function download(url: string): Buffer {
  return execFileSync('curl', ['-sSLf', '-A', USER_AGENT, url], { maxBuffer: 64 * 1024 * 1024 });
}
