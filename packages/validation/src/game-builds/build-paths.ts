/**
 * The path rules every file inside a game build must pass (kyp/backend/game-pipeline.md section 6), for ZIP
 * entries and folder uploads alike.
 *
 * The worker uses these functions before anything is extracted and again to build each target path; the API
 * uses them on a folder upload's manifest. One copy means the checks can never disagree. Plain TypeScript
 * with no Node.js or browser APIs, so the admin panel can use it too.
 */

/** The longest folder or file name, in UTF-8 bytes (the limit of common file systems). */
export const BUILD_PATH_MAX_SEGMENT_BYTES = 255;
/** The longest whole path, in UTF-8 bytes. */
export const BUILD_PATH_MAX_BYTES = 1_024;
/** The most levels a path may have, the file name included. */
export const BUILD_PATH_MAX_DEPTH = 20;

/** Files that operating systems add on their own. They are skipped, never served. */
const OS_LEFTOVER_FOLDER = '__MACOSX';
const OS_LEFTOVER_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

/** Archive formats. A build may never be only archives: archives inside a build are never extracted. */
const ARCHIVE_EXTENSIONS = ['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.zst'];

export type NormalisedBuildPath =
  | {
      ok: true;
      /** Forward slashes, no `.` or empty segments, no leading or trailing slash. Empty for the root folder. */
      path: string;
      isDirectory: boolean;
    }
  | {
      ok: false;
      /** What is wrong, finishing the sentence "The path …". */
      problem: string;
    };

/**
 * Checks a path and gives back the safe, normalised form. Anything that could point outside the build
 * folder, or that some file system would read differently, is refused rather than repaired. A trailing `/`
 * marks a folder.
 */
export function normaliseBuildPath(name: string): NormalisedBuildPath {
  if (hasControlCharacter(name)) {
    return refused('contains a control character');
  }
  if (name.includes('\\')) {
    return refused('uses a backslash; paths must use forward slashes');
  }
  if (name.startsWith('/')) {
    return refused('is absolute');
  }
  if (/^[A-Za-z]:/u.test(name)) {
    return refused('starts with a drive letter');
  }
  const isDirectory = name.endsWith('/');
  const segments = name.split('/').filter((segment) => segment !== '' && segment !== '.');
  if (segments.includes('..')) {
    return refused('climbs out of its folder with `..`');
  }
  if (segments.length === 0) {
    return isDirectory ? { ok: true, path: '', isDirectory } : refused('is empty');
  }
  if (segments.length > BUILD_PATH_MAX_DEPTH) {
    return refused(`is more than ${String(BUILD_PATH_MAX_DEPTH)} folders deep`);
  }
  if (segments.some((segment) => byteLength(segment) > BUILD_PATH_MAX_SEGMENT_BYTES)) {
    return refused(`has a name longer than ${String(BUILD_PATH_MAX_SEGMENT_BYTES)} bytes`);
  }
  const path = segments.join('/');
  if (byteLength(path) > BUILD_PATH_MAX_BYTES) {
    return refused(`is longer than ${String(BUILD_PATH_MAX_BYTES)} bytes`);
  }
  return { ok: true, path, isDirectory };
}

/**
 * The key two paths are compared by: the same file on a case-insensitive file system, or written with a
 * different Unicode form of the same letters, gets the same key.
 */
export function buildPathKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/** The folders above a normalised path, nearest to the root first: `a/b/c.js` gives `a` and `a/b`. */
export function parentFoldersOf(path: string): string[] {
  const segments = path.split('/');
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'));
}

/** `__MACOSX/…`, `.DS_Store`, `Thumbs.db` and `desktop.ini`: skipped when extracting and noted in the log. */
export function isOsLeftover(path: string): boolean {
  const segments = path.split('/');
  const fileName = segments.at(-1) ?? '';
  return segments[0] === OS_LEFTOVER_FOLDER || OS_LEFTOVER_FILES.has(fileName.toLowerCase());
}

/** Does the path name an archive (`.zip`, `.rar`, `.7z`, `.tar`, `.gz` and the like)? */
export function isArchiveFile(path: string): boolean {
  const lowerPath = path.toLowerCase();
  return ARCHIVE_EXTENSIONS.some((extension) => lowerPath.endsWith(extension));
}

function refused(problem: string): NormalisedBuildPath {
  return { ok: false, problem };
}

/** The length of `text` in UTF-8 bytes. Counted by hand: this package uses no Node.js or browser APIs. */
function byteLength(text: string): number {
  let bytes = 0;
  for (const character of text) {
    bytes += utf8LengthOf(character.codePointAt(0) ?? 0);
  }
  return bytes;
}

function utf8LengthOf(codePoint: number): number {
  if (codePoint < 0x80) {
    return 1;
  }
  if (codePoint < 0x800) {
    return 2;
  }
  return codePoint < 0x10000 ? 3 : 4;
}

/** C0 controls (NUL included), DEL and C1 controls. */
function hasControlCharacter(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}
