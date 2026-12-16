/**
 * Storage keys (kyp/backend/storage.md section 3). Keys are built only here, never typed by hand in a
 * service or job, and every part is checked: an id must be a UUID, a game key must be DNS-safe, and a
 * relative path from an uploaded build must stay inside its folder. A bad part throws `INVALID_KEY`.
 */
import { StorageError } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Short, random, lowercase and DNS-safe (decision 0013). No `-`, so it can never look like `preview-…`. */
const GAME_KEY = /^[a-z0-9]{4,32}$/;
const MEDIA_VARIANT = /^(original|w\d{2,4})$/;
const MEDIA_EXTENSION = /^[a-z0-9]{2,5}$/;

/** Path limits from kyp/backend/game-pipeline.md section 6 ("Path sanity"). */
const MAX_PATH_BYTES = 1_024;
const MAX_SEGMENT_BYTES = 255;
const MAX_DEPTH = 20;
// eslint-disable-next-line no-control-regex -- the point is to find control characters
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function invalid(message: string): never {
  throw new StorageError('INVALID_KEY', message);
}

function checkUuid(value: string, name: string): string {
  if (!UUID.test(value)) {
    invalid(`${name} must be a lowercase UUID.`);
  }
  return value;
}

function checkGameKey(gameKey: string): string {
  if (!GAME_KEY.test(gameKey)) {
    invalid('The game key must be 4 to 32 lowercase letters and digits.');
  }
  return gameKey;
}

/**
 * Check a path inside an uploaded build or upload: relative, `/`-separated, no `.` or `..` segments, no
 * empty segments, no backslash, no control characters, and within the length and depth limits.
 */
export function checkRelativePath(relativePath: string): string {
  if (relativePath === '' || relativePath.startsWith('/') || relativePath.endsWith('/')) {
    invalid('A relative path must not be empty, start with "/" or end with "/".');
  }
  if (relativePath.includes('\\')) {
    invalid('A relative path must use "/" only.');
  }
  if (CONTROL_CHARACTERS.test(relativePath)) {
    invalid('A relative path must not contain control characters.');
  }
  if (/^[a-zA-Z]:/.test(relativePath)) {
    invalid('A relative path must not start with a drive letter.');
  }
  if (Buffer.byteLength(relativePath) > MAX_PATH_BYTES) {
    invalid(`A relative path must be at most ${MAX_PATH_BYTES} bytes.`);
  }
  const segments = relativePath.split('/');
  if (segments.length > MAX_DEPTH) {
    invalid(`A relative path must be at most ${MAX_DEPTH} folders deep.`);
  }
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      invalid('A relative path must not contain empty, "." or ".." parts.');
    }
    if (Buffer.byteLength(segment) > MAX_SEGMENT_BYTES) {
      invalid(`Each part of a relative path must be at most ${MAX_SEGMENT_BYTES} bytes.`);
    }
  }
  return relativePath;
}

export const storageKeys = {
  /** `uploads/{uploadSessionId}/archive.zip` in quarantine. */
  uploadArchive(uploadSessionId: string): string {
    return `uploads/${checkUuid(uploadSessionId, 'The upload session id')}/archive.zip`;
  },

  /** `uploads/{uploadSessionId}/files/<relative path>` in quarantine. */
  uploadFile(uploadSessionId: string, relativePath: string): string {
    return `uploads/${checkUuid(uploadSessionId, 'The upload session id')}/files/${checkRelativePath(relativePath)}`;
  },

  /** `uploads/{uploadSessionId}/`: everything of one upload, ending in `/` so it never matches a longer id. */
  uploadPrefix(uploadSessionId: string): string {
    return `uploads/${checkUuid(uploadSessionId, 'The upload session id')}/`;
  },

  /** `uploads/{uploadSessionId}/files/`: where a folder upload's files go, ending in `/`. */
  uploadFilesPrefix(uploadSessionId: string): string {
    return `uploads/${checkUuid(uploadSessionId, 'The upload session id')}/files/`;
  },

  /** `games/{gameKey}/builds/{buildId}/<relative path>` in games. */
  buildFile(gameKey: string, buildId: string, relativePath: string): string {
    return `${storageKeys.buildPrefix(gameKey, buildId)}${checkRelativePath(relativePath)}`;
  },

  /** `games/{gameKey}/builds/{buildId}/`, ending in `/` so it never matches a longer build id. */
  buildPrefix(gameKey: string, buildId: string): string {
    return `${storageKeys.gamePrefix(gameKey)}builds/${checkUuid(buildId, 'The build id')}/`;
  },

  /** `games/{gameKey}/`: every build of one game, ending in `/` so it never matches a longer key. */
  gamePrefix(gameKey: string): string {
    return `games/${checkGameKey(gameKey)}/`;
  },

  /**
   * `submissions/{submissionId}/`: everything of one developer submission, in the games bucket (its
   * preview builds) and in quarantine (its image previews). Ending in `/`. The game hosts build their keys
   * as `games/{gameKey}/…`, so they can never name it (decision 0028 section 5).
   */
  submissionPrefix(submissionId: string): string {
    return `submissions/${checkUuid(submissionId, 'The submission id')}/`;
  },

  /** `submissions/{submissionId}/builds/{buildId}/` in games: a submission's private preview build. */
  submissionBuildPrefix(submissionId: string, buildId: string): string {
    return `${storageKeys.submissionPrefix(submissionId)}builds/${checkUuid(buildId, 'The build id')}/`;
  },

  /** `submissions/{submissionId}/builds/{buildId}/<relative path>` in games. */
  submissionBuildFile(submissionId: string, buildId: string, relativePath: string): string {
    return `${storageKeys.submissionBuildPrefix(submissionId, buildId)}${checkRelativePath(relativePath)}`;
  },

  /** `submissions/{submissionId}/images/{fileId}.webp` in quarantine: a checked image, re-encoded for review. */
  submissionImagePreview(submissionId: string, fileId: string): string {
    return `${storageKeys.submissionPrefix(submissionId)}images/${checkUuid(fileId, 'The file id')}.webp`;
  },

  /** `manifests/{buildId}.json` in games. Never served. */
  buildManifest(buildId: string): string {
    return `manifests/${checkUuid(buildId, 'The build id')}.json`;
  },

  /**
   * `media/{yyyy}/{mm}/{assetId}/{variant}.{ext}` in media, with the year and month of `createdAt` in UTC.
   * Variants have fixed names (`original`, `w640`, …): a user's file name never becomes a key.
   */
  mediaVariant(assetId: string, createdAt: Date, variant: string, extension: string): string {
    if (!MEDIA_VARIANT.test(variant)) {
      invalid('A media variant must be "original" or "w" followed by a width.');
    }
    if (!MEDIA_EXTENSION.test(extension)) {
      invalid('A media extension must be 2 to 5 lowercase letters or digits.');
    }
    return `${storageKeys.mediaPrefix(assetId, createdAt)}${variant}.${extension}`;
  },

  /** `media/{yyyy}/{mm}/{assetId}/`: every file of one asset, ending in `/`. */
  mediaPrefix(assetId: string, createdAt: Date): string {
    if (Number.isNaN(createdAt.getTime())) {
      invalid('The creation date is not a valid date.');
    }
    const year = createdAt.getUTCFullYear().toString();
    const month = (createdAt.getUTCMonth() + 1).toString().padStart(2, '0');
    return `media/${year}/${month}/${checkUuid(assetId, 'The asset id')}/`;
  },
};

/** The first part of a key, used by `publicUrls.media` to refuse keys from other areas. */
export function isMediaKey(key: string): boolean {
  return key.startsWith('media/') && !key.split('/').some((part) => part === '..' || part === '.');
}
