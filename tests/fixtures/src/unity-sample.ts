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
 * The project publishes no Gzip or uncompressed build, so those two are re-packed from this one
 * (`unitySamplePath('gzip' | 'uncompressed')`): the three `.br` files are decompressed, checked against the
 * SHA-256 of their content we recorded, and written as `.gz` or with no suffix, with `index.html` changed to
 * load the new names. Unity writes the same framework, data and WebAssembly for every compression mode
 * without the decompression fallback, so they are what a Unity export would hold, but they are not one.
 * The fallback mode (`.unityweb`) cannot be made this way: its loader carries Unity's own decompressor. It
 * still waits for the owner (kyp/backend/game-pipeline.md section 15).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, gzipSync } from 'node:zlib';

import { buildOnce } from './build-once.js';
import { GENERATED_FOLDER } from './generate.js';
import { readZipDirectory, readZipEntry } from './read-zip.js';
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

/** How the sample's framework, data and WebAssembly files are compressed. Brotli is the published build. */
export type UnitySampleCompression = 'brotli' | 'gzip' | 'uncompressed';

export const UNITY_SAMPLE_COMPRESSIONS: readonly UnitySampleCompression[] = [
  'brotli',
  'gzip',
  'uncompressed',
];

/** The three compressed files of the published build, with the SHA-256 of their decompressed content. */
const COMPRESSED: readonly { kind: 'framework' | 'data' | 'wasm'; path: string; sha256: string }[] =
  [
    {
      kind: 'framework',
      path: 'Build/0d3fba1d906516edf1bce42e25d8a7db.framework.js.br',
      sha256: '0c1c6f18cf64a2c69ab6c1e3aab514e7818b134fe4d3d5cc4f4e502b829d5174',
    },
    {
      kind: 'data',
      path: 'Build/246e2c54cdd8a4fcce9015c52b6ce173.data.br',
      sha256: '58c2847bb645841f690619f851355eba3be2d65007dda034c3f0e7208f6eaf12',
    },
    {
      kind: 'wasm',
      path: 'Build/5f10207c26fad83d0cb6ce22539d9057.wasm.br',
      sha256: '04678339a4ddd08122d5e220b69ee2ea7f5252a8082caf3b334fc1377af418ab',
    },
  ];

const SUFFIXES: Record<UnitySampleCompression, string> = {
  brotli: '.br',
  gzip: '.gz',
  uncompressed: '',
};

export interface UnitySampleFiles {
  loader: string;
  framework: string;
  data: string;
  wasm: string;
  /** How many files the build has. */
  count: number;
}

/** The files of a sample, by kind, for tests that check what the pipeline made of each. */
export function unitySampleFiles(compression: UnitySampleCompression): UnitySampleFiles {
  const named = (kind: 'framework' | 'data' | 'wasm'): string =>
    renamed(compressedFile(kind).path, compression);
  return {
    loader: 'Build/4b674935184f3baf6ea24c33ff80067f.loader.js',
    framework: named('framework'),
    data: named('data'),
    wasm: named('wasm'),
    count: FILES.length,
  };
}

/** The files of the published (Brotli) sample. */
export const UNITY_SAMPLE_FILES = unitySampleFiles('brotli');

const UNITY_FOLDER = join(GENERATED_FOLDER, 'unity');

/**
 * The path of the sample's ZIP with its files compressed as asked, made first if this machine lacks it:
 * the published Brotli build is downloaded and checked, the others are re-packed from it.
 */
export function unitySamplePath(compression: UnitySampleCompression = 'brotli'): string {
  // The name carries the version and the pinned hashes, so a changed pin is made again. The published
  // build's name depends on its own files only, so changing the re-packing does not download it again.
  const pinned = compression === 'brotli' ? FILES : [...FILES, ...COMPRESSED];
  const pins = createHash('sha256')
    .update(pinned.map((file) => `${file.path} ${file.sha256}`).join('\n'))
    .digest('hex')
    .slice(0, 12);
  const variant = compression === 'brotli' ? '' : `-${compression}`;
  const name = `sample-unity-loading-test-${UNITY_SAMPLE_VERSION}${variant}-${pins}.zip`;
  if (compression === 'brotli') {
    return buildOnce(UNITY_FOLDER, join(UNITY_FOLDER, name), buildSample);
  }
  // Made before the lock is taken: making it takes the same lock.
  const published = unitySamplePath('brotli');
  return buildOnce(UNITY_FOLDER, join(UNITY_FOLDER, name), (target) =>
    repack(target, published, compression),
  );
}

function compressedFile(kind: 'framework' | 'data' | 'wasm'): (typeof COMPRESSED)[number] {
  const file = COMPRESSED.find((candidate) => candidate.kind === kind);
  if (file === undefined) {
    throw new Error(`The Unity sample has no ${kind} file.`);
  }
  return file;
}

function renamed(brotliPath: string, compression: UnitySampleCompression): string {
  return `${brotliPath.slice(0, -'.br'.length)}${SUFFIXES[compression]}`;
}

/** Re-packs the published build: its Brotli files decompressed, then gzipped or left as they are. */
function repack(target: string, published: string, compression: 'gzip' | 'uncompressed'): void {
  const archive = readFileSync(published);
  const directory = readZipDirectory(archive);
  if (directory === undefined) {
    throw new Error('The Unity sample ZIP cannot be read.');
  }
  const entries = directory.map((entry): ZipEntry => {
    const data = readZipEntry(archive, entry);
    const compressed = COMPRESSED.find((file) => file.path === entry.path);
    if (compressed !== undefined) {
      const content = brotliDecompressSync(data);
      if (createHash('sha256').update(content).digest('hex') !== compressed.sha256) {
        throw new Error(`${entry.path} does not decompress to the content we recorded.`);
      }
      return compression === 'gzip'
        ? {
            path: renamed(entry.path, compression),
            data: gzipSync(content, { level: 9 }),
            method: 'store',
          }
        : { path: renamed(entry.path, compression), data: content, method: 'deflate' };
    }
    if (entry.path === 'index.html') {
      return { path: entry.path, data: pageLoading(data.toString('utf8'), compression) };
    }
    return { path: entry.path, data };
  });
  writeFileSync(`${target}.tmp`, createZip(entries));
  renameSync(`${target}.tmp`, target);
}

/** The sample's `index.html`, changed to load (and preload) the re-packed files' names. */
function pageLoading(page: string, compression: 'gzip' | 'uncompressed'): string {
  let changed = page;
  for (const { path } of COMPRESSED) {
    const brotliName = path.slice('Build/'.length);
    const name = renamed(brotliName, compression);
    if (!changed.includes(brotliName)) {
      throw new Error(`The Unity sample's index.html no longer loads ${brotliName}.`);
    }
    changed = changed.replaceAll(brotliName, name);
  }
  return changed;
}

function buildSample(target: string): void {
  const entries: ZipEntry[] = FILES.map(({ path, sha256 }) => {
    const data = downloadPinned(`${BUILD_URL}/${path}`, sha256);
    // Brotli files gain nothing from deflate.
    return { path, data, method: path.endsWith('.br') ? 'store' : 'deflate' };
  });
  writeFileSync(`${target}.tmp`, createZip(entries));
  renameSync(`${target}.tmp`, target);
}

/**
 * Short network trouble (CI once could not reach deml.io for two minutes) is retried; each attempt has a
 * limit, as the download blocks the test that asked for the sample until it ends.
 */
const CURL_RETRY_OPTIONS = [
  '--connect-timeout',
  '20',
  '--max-time',
  '60',
  '--retry',
  '3',
  '--retry-delay',
  '5',
  '--retry-all-errors',
];

/**
 * How many times a file is downloaded before a wrong SHA-256 fails the test. The site once answered one CI
 * runner with other content and status 200 (CI run 49542422787) while serving the pinned file to everyone
 * else, so a mismatch is tried again; a build that really changed fails every attempt.
 */
const PINNED_ATTEMPTS = 3;
const PINNED_RETRY_DELAY_MS = 10_000;

function downloadPinned(url: string, sha256: string): Buffer {
  let received = '';
  for (let attempt = 1; attempt <= PINNED_ATTEMPTS; attempt += 1) {
    const data = download(url);
    if (createHash('sha256').update(data).digest('hex') === sha256) {
      return data;
    }
    received = `${data.length} bytes`;
    if (attempt < PINNED_ATTEMPTS) {
      waitSync(PINNED_RETRY_DELAY_MS);
    }
  }
  throw new Error(
    `${url} does not match its recorded SHA-256 after ${PINNED_ATTEMPTS} downloads (last: ${received}): ` +
      'the published build changed. Pin the new files in tests/fixtures/src/unity-sample.ts after checking them.',
  );
}

/** Blocks for a moment: the sample is made synchronously, under a file lock. */
function waitSync(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function download(url: string): Buffer {
  return execFileSync('curl', ['-sSLf', ...CURL_RETRY_OPTIONS, '-A', USER_AGENT, url], {
    maxBuffer: 64 * 1024 * 1024,
  });
}
