/**
 * Pre-compressed game files (kyp/backend/game-pipeline.md section 10). `name.js.br` and `name.js.gz` are a
 * JavaScript file compressed ahead of time: served as `text/javascript` with `Content-Encoding: br` or
 * `gzip`, so the browser decompresses it.
 *
 * `.unityweb` files (Unity's "decompression fallback" builds) say nothing about their compression in their
 * name, so it is read from their first bytes. When we are not sure, no `Content-Encoding` is sent: Unity's
 * loader then decompresses the file itself, which is slower but works, whereas a wrong encoding breaks the
 * game.
 */
import { brotliDecompressSync, constants } from 'node:zlib';

import { mappedContentTypeOf } from './content-types.js';

export type ContentEncoding = 'br' | 'gzip';

/** How much of a `.unityweb` file `unitywebEncodingOf` needs. */
export const FIRST_BYTES_LENGTH = 64 * 1024;

const ENCODING_SUFFIXES: Readonly<Record<string, ContentEncoding>> = { '.br': 'br', '.gz': 'gzip' };

/** What Unity writes into every Brotli `.unityweb` file, as a metadata block near the start. */
const UNITY_BROTLI_MARKER = 'UnityWeb Compressed Content (brotli)';

export interface Precompressed {
  /** The file's name without the compression suffix: `game.wasm` for `game.wasm.br`. */
  innerPath: string;
  encoding: ContentEncoding;
}

/**
 * `name.<known type>.br` or `.gz`. The inner name must be a type we know, so `levels.gz`, which a game may
 * want to unpack itself, is served as it is.
 */
export function precompressedByName(path: string): Precompressed | undefined {
  const match = /^(.+)(\.br|\.gz)$/iu.exec(path);
  const innerPath = match?.[1];
  const suffix = match?.[2]?.toLowerCase();
  if (
    innerPath === undefined ||
    suffix === undefined ||
    mappedContentTypeOf(innerPath) === undefined
  ) {
    return undefined;
  }
  const encoding = ENCODING_SUFFIXES[suffix];
  return encoding === undefined ? undefined : { innerPath, encoding };
}

/** Whether the file needs its first bytes read before its headers can be decided. */
export function needsFirstBytes(path: string): boolean {
  return /\.unityweb$/iu.test(path);
}

/**
 * The real compression of a `.unityweb` file, from its first bytes:
 * - gzip has a magic number (`1f 8b 08`);
 * - Brotli has none, so it is Unity's marker, or the start decompressing cleanly into what the inner name
 *   says the file is (`\0asm` for `.wasm`, `UnityWebData` for `.data`, text for `.js`).
 */
export function unitywebEncodingOf(
  path: string,
  firstBytes: Uint8Array,
): ContentEncoding | undefined {
  const head = Buffer.from(firstBytes.buffer, firstBytes.byteOffset, firstBytes.byteLength);
  if (head[0] === 0x1f && head[1] === 0x8b && head[2] === 0x08) {
    return 'gzip';
  }
  if (head.subarray(0, 256).includes(UNITY_BROTLI_MARKER, 0, 'latin1')) {
    return 'br';
  }
  const start = brotliStartOf(head);
  return start !== undefined && looksLikeInnerFile(path, start) ? 'br' : undefined;
}

/** The decompressed start of `head`, or `undefined` when it is not Brotli data. */
function brotliStartOf(head: Buffer): Buffer | undefined {
  try {
    // FLUSH, not FINISH: `head` is only the start of the file, which is fine.
    return brotliDecompressSync(head, {
      finishFlush: constants.BROTLI_OPERATION_FLUSH,
      maxOutputLength: FIRST_BYTES_LENGTH,
    });
  } catch {
    return undefined;
  }
}

function looksLikeInnerFile(path: string, start: Buffer): boolean {
  const inner = path.toLowerCase().replace(/\.unityweb$/u, '');
  if (inner.endsWith('.wasm')) {
    return start.subarray(0, 4).equals(Buffer.from([0x00, 0x61, 0x73, 0x6d]));
  }
  if (inner.endsWith('.data')) {
    return start.toString('latin1', 0, 12) === 'UnityWebData';
  }
  if (inner.endsWith('.js')) {
    return start.length > 0 && isText(start.subarray(0, 512));
  }
  return false;
}

/** Printable ASCII, whitespace and UTF-8 bytes only; no control characters. */
function isText(bytes: Buffer): boolean {
  return bytes.every((byte) => byte >= 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d);
}
