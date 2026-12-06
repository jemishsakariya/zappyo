/**
 * One small sample of every kind of game file, with the headers it must be stored and served with
 * (kyp/backend/game-pipeline.md section 10, kyp/deployment.md section 4). The header test (P2-PL-04) serves
 * these through the proxy; the worker's header function (`gameFileHeaders`, P2-BE-16) is checked against the same table.
 *
 * Pre-compressed samples hold real Brotli or gzip data, so a test can prove the bytes arrive exactly as
 * stored: not compressed a second time, and not decompressed on the way.
 */
import { brotliCompressSync, gzipSync } from 'node:zlib';

import { solidColourPng } from './content.js';

export interface GameHeaderSample {
  /** Path inside the build. */
  path: string;
  data: Buffer;
  contentType: string;
  /** Absent for files that are not pre-compressed. */
  contentEncoding?: 'br' | 'gzip';
  cacheControl: string;
}

/** Every file except HTML: the build id is in the URL, so the file can never change. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
/** Pre-compressed files also forbid the CDN and the proxy from changing them. */
export const PRECOMPRESSED_CACHE = `${IMMUTABLE_CACHE}, no-transform`;

const SCRIPT = Buffer.from('// header sample\nconsole.log("loaded");\n'.repeat(20));
const JSON_TEXT = Buffer.from(
  JSON.stringify({ sample: true, values: Array.from({ length: 50 }, (_, i) => i) }),
);
/** The smallest valid WebAssembly module: the magic number and version 1. */
const WASM = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const BINARY = Buffer.from(Array.from({ length: 512 }, (_, index) => (index * 37) % 256));
/** Unity's data files start with this signature, which is how a Brotli `.data.unityweb` is recognised. */
const UNITY_DATA = Buffer.concat([Buffer.from('UnityWebData1.0\0', 'latin1'), BINARY]);

function plain(path: string, data: Buffer, contentType: string): GameHeaderSample {
  return { path, data, contentType, cacheControl: IMMUTABLE_CACHE };
}

function brotli(path: string, data: Buffer, contentType: string): GameHeaderSample {
  return {
    path,
    data: brotliCompressSync(data),
    contentType,
    contentEncoding: 'br',
    cacheControl: PRECOMPRESSED_CACHE,
  };
}

function gzip(path: string, data: Buffer, contentType: string): GameHeaderSample {
  // Node writes no file name and a zero modification time, so the bytes are the same on every run.
  return {
    path,
    data: gzipSync(data, { level: 9 }),
    contentType,
    contentEncoding: 'gzip',
    cacheControl: PRECOMPRESSED_CACHE,
  };
}

export function gameHeaderSamples(): GameHeaderSample[] {
  return [
    // Plain files
    plain('js/sample.js', SCRIPT, 'text/javascript'),
    plain('js/sample.mjs', SCRIPT, 'text/javascript'),
    plain('data/level.json', JSON_TEXT, 'application/json'),
    plain('css/style.css', Buffer.from('body { margin: 0; }\n'), 'text/css'),
    plain('img/sprite.png', solidColourPng(4, 4, [0, 128, 255, 255]), 'image/png'),
    plain(
      'img/icon.svg',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/svg+xml',
    ),
    plain('Build/game.wasm', WASM, 'application/wasm'),
    plain('Build/game.data', BINARY, 'application/octet-stream'),
    plain('Build/game.unityweb', BINARY, 'application/octet-stream'),
    plain('game.pck', BINARY, 'application/octet-stream'),
    plain('assets/level.bundle', BINARY, 'application/octet-stream'),
    plain('assets/custom.xyz', BINARY, 'application/octet-stream'),
    // Pre-compressed files (Unity and others)
    brotli('Build/game.wasm.br', WASM, 'application/wasm'),
    gzip('Build/game.wasm.gz', WASM, 'application/wasm'),
    brotli('Build/game.framework.js.br', SCRIPT, 'text/javascript'),
    gzip('Build/game.framework.js.gz', SCRIPT, 'text/javascript'),
    brotli('Build/game.data.br', BINARY, 'application/octet-stream'),
    gzip('Build/game.data.gz', BINARY, 'application/octet-stream'),
    brotli('Build/game.symbols.json.br', JSON_TEXT, 'application/json'),
    gzip('Build/game.symbols.json.gz', JSON_TEXT, 'application/json'),
    brotli('Build/web.wasm.unityweb', WASM, 'application/wasm'),
    brotli('Build/web.data.unityweb', UNITY_DATA, 'application/octet-stream'),
  ];
}
