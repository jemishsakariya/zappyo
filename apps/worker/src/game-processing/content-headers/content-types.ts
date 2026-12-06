/**
 * Our own extension-to-Content-Type map for game files (kyp/backend/game-pipeline.md section 10). The type
 * never comes from the upload. A file whose extension is not here is served as `application/octet-stream`
 * and listed as an unknown file type in the scan result.
 */

export const UNKNOWN_CONTENT_TYPE = 'application/octet-stream';

const BINARY = UNKNOWN_CONTENT_TYPE;

/** Lowercase extensions with their dot. Engine data files are listed so they count as known. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  // Pages, scripts and data
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.css': 'text/css',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml',
  // Images
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.ktx2': 'image/ktx2',
  // Audio
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.weba': 'audio/webm',
  '.mid': 'audio/midi',
  '.midi': 'audio/midi',
  // Video
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  // Fonts
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  // 3D models
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  // Engine data: known, but binary (Unity, Godot, Emscripten, asset bundles)
  '.data': BINARY,
  '.pck': BINARY,
  '.unityweb': BINARY,
  '.bundle': BINARY,
  '.bin': BINARY,
  '.mem': BINARY,
  '.basis': BINARY,
  // Compressed files served as they are (a pre-compressed file of a known type is handled before this)
  '.gz': 'application/gzip',
  '.br': BINARY,
};

/** `.js` for `Build/game.framework.js`; `''` when the file name has no dot after its first character. */
export function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

/** The type from our map, or `undefined` when the extension is not in it. */
export function mappedContentTypeOf(path: string): string | undefined {
  // Every key starts with a dot, so no inherited object property can match.
  return CONTENT_TYPES[extensionOf(path)];
}

/** Whether our map knows the file's type. "Unknown" means exactly "served as octet-stream for want of a type". */
export function hasKnownContentType(path: string): boolean {
  return mappedContentTypeOf(path) !== undefined;
}
