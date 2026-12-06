/**
 * The headers each game file is stored with (kyp/backend/game-pipeline.md section 10, kyp/backend/storage.md
 * section 5). The worker decides them once, at `STORE` (and again in `apply-build-headers`); the proxy
 * serves them as they are and adds `X-Content-Type-Options: nosniff` itself.
 */
import type { ObjectHeaders } from '@zappyo/storage';

import { UNKNOWN_CONTENT_TYPE, mappedContentTypeOf } from './content-types.js';
import {
  needsFirstBytes,
  precompressedByName,
  unitywebEncodingOf,
  type ContentEncoding,
} from './precompressed.js';

/** Every file except HTML: the build id is in the URL, so the file can never change. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
/**
 * HTML documents: a minute, so header changes and the emergency disable switch reach visitors fast. The
 * proxy's game-origin check runs on every HTML request that reaches it.
 */
export const HTML_CACHE = 'public, max-age=60';
/** Added to pre-compressed files: the CDN and the proxy must not compress (or decompress) them again. */
const NO_TRANSFORM = ', no-transform';

export interface GameFileHeaderOptions {
  /** The game's `is_cross_origin_isolated`: every file is stored with the metadata `isolation: on`. */
  crossOriginIsolated: boolean;
  /** The file's first `FIRST_BYTES_LENGTH` bytes. Required when `needsFirstBytes(path)`. */
  firstBytes?: Uint8Array;
}

/** The game file headers: `ObjectHeaders` without the checksum, which the `STORE` stage adds. */
export type GameFileHeaders = Pick<
  ObjectHeaders,
  'contentType' | 'contentEncoding' | 'cacheControl'
> & {
  metadata: { isolation?: 'on' };
};

/** The full header set for the file at `path` (relative to the build) in a build with these options. */
export function gameFileHeaders(path: string, options: GameFileHeaderOptions): GameFileHeaders {
  const { contentType, contentEncoding } = typeAndEncodingOf(path, options.firstBytes);
  return headersOf(contentType, contentEncoding, options.crossOriginIsolated);
}

/**
 * The headers of a file already stored, from its manifest entry (`apply-build-headers`). The type and the
 * encoding were decided at `STORE` and do not change; only the isolation metadata can.
 */
export function storedFileHeaders(
  file: { contentType: string; contentEncoding: string | null },
  crossOriginIsolated: boolean,
): GameFileHeaders {
  return headersOf(file.contentType, file.contentEncoding ?? undefined, crossOriginIsolated);
}

function headersOf(
  contentType: string,
  contentEncoding: string | undefined,
  crossOriginIsolated: boolean,
): GameFileHeaders {
  const cache = isHtml(contentType) ? HTML_CACHE : IMMUTABLE_CACHE;
  return {
    contentType,
    contentEncoding,
    cacheControl: contentEncoding === undefined ? cache : `${cache}${NO_TRANSFORM}`,
    metadata: crossOriginIsolated ? { isolation: 'on' } : {},
  };
}

function typeAndEncodingOf(
  path: string,
  firstBytes: Uint8Array | undefined,
): { contentType: string; contentEncoding: ContentEncoding | undefined } {
  if (needsFirstBytes(path)) {
    if (firstBytes === undefined) {
      throw new Error(`The headers of ${path} depend on its first bytes, which were not given.`);
    }
    const innerPath = path.replace(/\.unityweb$/iu, '');
    return {
      contentType: mappedContentTypeOf(innerPath) ?? UNKNOWN_CONTENT_TYPE,
      contentEncoding: unitywebEncodingOf(path, firstBytes),
    };
  }
  const precompressed = precompressedByName(path);
  if (precompressed !== undefined) {
    return {
      contentType: mappedContentTypeOf(precompressed.innerPath) ?? UNKNOWN_CONTENT_TYPE,
      contentEncoding: precompressed.encoding,
    };
  }
  return {
    contentType: mappedContentTypeOf(path) ?? UNKNOWN_CONTENT_TYPE,
    contentEncoding: undefined,
  };
}

function isHtml(contentType: string): boolean {
  return contentType.startsWith('text/html') || contentType.startsWith('application/xhtml+xml');
}
