import { randomBytes } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';

import {
  IMMUTABLE_CACHE as SAMPLE_IMMUTABLE_CACHE,
  gameHeaderSamples,
} from '@zappyo/test-fixtures';
import { describe, expect, it } from 'vitest';

import { UNKNOWN_CONTENT_TYPE, extensionOf, hasKnownContentType } from './content-types.js';
import {
  HTML_CACHE,
  IMMUTABLE_CACHE,
  gameFileHeaders,
  storedFileHeaders,
} from './game-file-headers.js';
import {
  FIRST_BYTES_LENGTH,
  needsFirstBytes,
  precompressedByName,
  unitywebEncodingOf,
} from './precompressed.js';

const PLAIN = { crossOriginIsolated: false };
const PRECOMPRESSED_CACHE = `${IMMUTABLE_CACHE}, no-transform`;
const WASM = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const BINARY = Buffer.from(Array.from({ length: 512 }, (_, index) => (index * 37) % 256));

describe('gameFileHeaders against the shared header table', () => {
  it('uses the same immutable lifetime as the table', () => {
    expect(IMMUTABLE_CACHE).toBe(SAMPLE_IMMUTABLE_CACHE);
  });

  it.each(gameHeaderSamples().map((sample) => [sample.path, sample]))('%s', (path, sample) => {
    const options = { ...PLAIN, firstBytes: sample.data.subarray(0, FIRST_BYTES_LENGTH) };
    expect(gameFileHeaders(path, options)).toEqual({
      contentType: sample.contentType,
      contentEncoding: sample.contentEncoding,
      cacheControl: sample.cacheControl,
      metadata: {},
    });
  });
});

describe('gameFileHeaders, the rows of game-pipeline.md section 10', () => {
  it.each([
    ['index.html', 'text/html; charset=utf-8'],
    ['menu/PAGE.HTM', 'text/html; charset=utf-8'],
    ['js/game.js', 'text/javascript'],
    ['js/game.mjs', 'text/javascript'],
    ['Build/game.wasm', 'application/wasm'],
    ['Build/game.data', 'application/octet-stream'],
    ['game.pck', 'application/octet-stream'],
    ['assets/x.bundle', 'application/octet-stream'],
    ['data/level.json', 'application/json'],
    ['style.css', 'text/css'],
    ['img/a.png', 'image/png'],
    ['img/a.JPG', 'image/jpeg'],
    ['img/a.svg', 'image/svg+xml'],
    ['sound/a.mp3', 'audio/mpeg'],
    ['sound/a.ogg', 'audio/ogg'],
    ['video/intro.mp4', 'video/mp4'],
    ['fonts/a.woff2', 'font/woff2'],
  ])('%s is %s', (path, contentType) => {
    expect(gameFileHeaders(path, PLAIN).contentType).toBe(contentType);
  });

  it.each([
    ['Build/game.wasm.br', 'application/wasm', 'br'],
    ['Build/game.wasm.gz', 'application/wasm', 'gzip'],
    ['Build/game.framework.js.br', 'text/javascript', 'br'],
    ['Build/game.loader.js.GZ', 'text/javascript', 'gzip'],
    ['Build/game.data.br', 'application/octet-stream', 'br'],
    ['Build/game.data.gz', 'application/octet-stream', 'gzip'],
    ['Build/game.symbols.json.br', 'application/json', 'br'],
    ['Build/game.symbols.json.gz', 'application/json', 'gzip'],
  ])('%s is pre-compressed: %s with %s', (path, contentType, contentEncoding) => {
    expect(gameFileHeaders(path, PLAIN)).toEqual({
      contentType,
      contentEncoding,
      cacheControl: PRECOMPRESSED_CACHE,
      metadata: {},
    });
  });

  it('serves an unknown extension as application/octet-stream', () => {
    for (const path of ['level.custom', 'README', 'archive.xyz.', '.hidden']) {
      expect(gameFileHeaders(path, PLAIN)).toEqual({
        contentType: UNKNOWN_CONTENT_TYPE,
        contentEncoding: undefined,
        cacheControl: IMMUTABLE_CACHE,
        metadata: {},
      });
    }
  });

  it('gives HTML the short lifetime, and everything else the immutable one', () => {
    expect(gameFileHeaders('index.html', PLAIN).cacheControl).toBe(HTML_CACHE);
    expect(gameFileHeaders('page.xhtml', PLAIN).cacheControl).toBe(HTML_CACHE);
    expect(gameFileHeaders('index.html.gz', PLAIN)).toMatchObject({
      contentType: 'text/html; charset=utf-8',
      cacheControl: `${HTML_CACHE}, no-transform`,
    });
    expect(gameFileHeaders('js/game.js', PLAIN).cacheControl).toBe(IMMUTABLE_CACHE);
    expect(HTML_CACHE).toMatch(/max-age=60$/u);
  });

  it('stores every file of an isolated build with the isolation flag', () => {
    const isolated = { crossOriginIsolated: true };
    for (const path of ['index.html', 'Build/game.wasm.br', 'img/a.png', 'level.custom']) {
      expect(gameFileHeaders(path, isolated).metadata).toEqual({ isolation: 'on' });
    }
  });

  it('serves a compressed file of unknown inside type as it is', () => {
    expect(gameFileHeaders('levels.gz', PLAIN)).toEqual({
      contentType: 'application/gzip',
      contentEncoding: undefined,
      cacheControl: IMMUTABLE_CACHE,
      metadata: {},
    });
    expect(gameFileHeaders('blob.br', PLAIN).contentEncoding).toBeUndefined();
    expect(gameFileHeaders('save.custom.gz', PLAIN).contentEncoding).toBeUndefined();
  });

  it('refuses to guess a .unityweb file without its first bytes', () => {
    expect(() => gameFileHeaders('Build/web.wasm.unityweb', PLAIN)).toThrow(/first bytes/u);
  });
});

describe('storedFileHeaders (apply-build-headers, from the manifest)', () => {
  it('gives a stored file the same headers STORE gave it, for either isolation setting', () => {
    const unityweb = { path: 'Build/web.wasm.unityweb', firstBytes: gzipSync(WASM) };
    for (const crossOriginIsolated of [false, true]) {
      for (const file of [{ path: 'index.html' }, { path: 'Build/game.wasm.br' }, unityweb]) {
        const atStore = gameFileHeaders(file.path, {
          crossOriginIsolated,
          ...('firstBytes' in file ? { firstBytes: file.firstBytes } : {}),
        });
        const fromManifest = storedFileHeaders(
          { contentType: atStore.contentType, contentEncoding: atStore.contentEncoding ?? null },
          crossOriginIsolated,
        );
        expect(fromManifest, file.path).toEqual(atStore);
      }
    }
  });

  it('keeps HTML short-lived and marks encoded files no-transform', () => {
    expect(storedFileHeaders({ contentType: 'text/html', contentEncoding: null }, true)).toEqual({
      contentType: 'text/html',
      contentEncoding: undefined,
      cacheControl: HTML_CACHE,
      metadata: { isolation: 'on' },
    });
    expect(
      storedFileHeaders({ contentType: 'application/wasm', contentEncoding: 'br' }, false),
    ).toEqual({
      contentType: 'application/wasm',
      contentEncoding: 'br',
      cacheControl: PRECOMPRESSED_CACHE,
      metadata: {},
    });
  });
});

describe('.unityweb files', () => {
  it('reads gzip from the magic number', () => {
    expect(unitywebEncodingOf('Build/web.data.unityweb', gzipSync(BINARY))).toBe('gzip');
    expect(unitywebEncodingOf('Build/x.unityweb', Buffer.from([0x1f, 0x8b, 0x07]))).toBeUndefined();
  });

  it("reads Brotli from Unity's marker, whatever the inner name", () => {
    const unityBrotli = Buffer.concat([
      Buffer.from([0x6b, 0x00, 0x00]),
      Buffer.from('UnityWeb Compressed Content (brotli)', 'latin1'),
      BINARY,
    ]);
    expect(unitywebEncodingOf('Build/0123abcd.unityweb', unityBrotli)).toBe('br');
    const markerTooLate = Buffer.concat([Buffer.alloc(300), unityBrotli]);
    expect(unitywebEncodingOf('Build/0123abcd.unityweb', markerTooLate)).toBeUndefined();
  });

  it('reads Brotli without the marker only when the start is what the inner name says', () => {
    const wasm = brotliCompressSync(WASM);
    expect(unitywebEncodingOf('Build/web.wasm.unityweb', wasm)).toBe('br');
    expect(unitywebEncodingOf('Build/web.data.unityweb', wasm)).toBeUndefined();
    expect(unitywebEncodingOf('Build/web.unityweb', wasm)).toBeUndefined();
    const data = brotliCompressSync(Buffer.from('UnityWebData1.0\0rest', 'latin1'));
    expect(unitywebEncodingOf('Build/web.data.unityweb', data)).toBe('br');
    const script = brotliCompressSync('function unityFramework(Module) {\n\treturn Module;\r\n}');
    expect(unitywebEncodingOf('Build/web.framework.js.unityweb', script)).toBe('br');
    const binaryScript = brotliCompressSync(Buffer.from([0x66, 0x00, 0x01]));
    expect(unitywebEncodingOf('Build/web.framework.js.unityweb', binaryScript)).toBeUndefined();
    expect(
      unitywebEncodingOf('Build/web.framework.js.unityweb', brotliCompressSync('')),
    ).toBeUndefined();
  });

  it('reads the start of a big Brotli file even though it is cut off', () => {
    const big = brotliCompressSync(Buffer.concat([WASM, randomBytes(200_000)]));
    expect(big.length).toBeGreaterThan(FIRST_BYTES_LENGTH);
    expect(unitywebEncodingOf('Build/web.wasm.unityweb', big.subarray(0, FIRST_BYTES_LENGTH))).toBe(
      'br',
    );
  });

  it('sends no encoding for an uncompressed file', () => {
    expect(unitywebEncodingOf('Build/web.wasm.unityweb', WASM)).toBeUndefined();
    expect(unitywebEncodingOf('Build/web.data.unityweb', BINARY)).toBeUndefined();
    expect(gameFileHeaders('Build/web.wasm.unityweb', { ...PLAIN, firstBytes: WASM })).toEqual({
      contentType: 'application/wasm',
      contentEncoding: undefined,
      cacheControl: IMMUTABLE_CACHE,
      metadata: {},
    });
  });

  it('works on a view into a bigger buffer', () => {
    const wasm = brotliCompressSync(WASM);
    const bigger = Buffer.concat([Buffer.alloc(10, 0xff), wasm]);
    expect(unitywebEncodingOf('Build/web.wasm.unityweb', bigger.subarray(10))).toBe('br');
  });
});

describe('the helpers', () => {
  it('hasKnownContentType knows the map and nothing else', () => {
    expect(hasKnownContentType('Build/game.unityweb')).toBe(true);
    expect(hasKnownContentType('a/B.PNG')).toBe(true);
    expect(hasKnownContentType('level.custom')).toBe(false);
    expect(hasKnownContentType('Makefile')).toBe(false);
    expect(hasKnownContentType('constructor')).toBe(false);
    expect(hasKnownContentType('x.constructor')).toBe(false);
  });

  it('extensionOf takes the last extension of the file name only', () => {
    expect(extensionOf('Build/game.framework.JS')).toBe('.js');
    expect(extensionOf('v1.2/readme')).toBe('');
    expect(extensionOf('.htaccess')).toBe('');
  });

  it('needsFirstBytes is only for .unityweb', () => {
    expect(needsFirstBytes('Build/a.UNITYWEB')).toBe(true);
    expect(needsFirstBytes('Build/a.wasm.br')).toBe(false);
  });

  it('precompressedByName gives the inner name', () => {
    expect(precompressedByName('Build/a.wasm.br')).toEqual({
      innerPath: 'Build/a.wasm',
      encoding: 'br',
    });
    expect(precompressedByName('.br')).toBeUndefined();
    expect(precompressedByName('a.wasm')).toBeUndefined();
  });
});
