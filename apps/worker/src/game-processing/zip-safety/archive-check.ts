/**
 * The `ARCHIVE_CHECK` stage (kyp/backend/game-pipeline.md section 6, "Before extracting"): reads only the
 * ZIP's central directory and refuses anything unsafe before a single byte is extracted.
 *
 * The sizes in the directory are the archive's own claims. They are good enough to refuse an archive early,
 * but extraction must still count the real bytes (`evil-lying-sizes.zip`).
 */
import { open } from 'node:fs/promises';

import {
  buildPathKey,
  isArchiveFile,
  isOsLeftover,
  normaliseBuildPath,
  parentFoldersOf,
  type BuildErrorCode,
  type UploadsSettings,
} from '@zappyo/validation';
import type { Entry, ZipFile } from 'yauzl';

import { decodeEntryName } from './archive-paths.js';
import { openZip } from './open-zip.js';

/** The upload settings this check needs. */
export type ArchiveLimits = Pick<
  UploadsSettings,
  'maxFileCount' | 'maxExtractedBytes' | 'maxSingleFileBytes' | 'maxCompressionRatio'
>;

export type ArchiveCheckCode = Extract<
  BuildErrorCode,
  | 'INVALID_ARCHIVE'
  | 'TOO_MANY_FILES'
  | 'ARCHIVE_TOO_LARGE'
  | 'ZIP_BOMB_SUSPECTED'
  | 'UNSAFE_PATH'
  | 'UNSAFE_FILE_TYPE'
>;

export type ArchiveCheckResult =
  | {
      ok: true;
      /** How many files the archive holds (folders not counted). */
      fileCount: number;
      /** The total uncompressed size the archive declares. */
      declaredBytes: number;
    }
  | { ok: false; code: ArchiveCheckCode; message: string };

type Refusal = Extract<ArchiveCheckResult, { ok: false }>;

/**
 * Below this size a high compression ratio cannot hurt, and small text files (a JSON map full of zeros)
 * reach 100:1 honestly. Size limits still apply to them.
 */
export const RATIO_CHECK_MIN_BYTES = 1024 * 1024;

/** `PK\x03\x04`: a plain ZIP starts with the local header of its first entry. */
const LOCAL_FILE_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const FLAG_ENCRYPTED = 0x1;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
/** The file-type bits of a Unix mode, and the two types a build may contain. */
const FILE_TYPE_BITS = 0o170000;
const REGULAR_FILE = 0o100000;
const FOLDER = 0o040000;
const SYMBOLIC_LINK = 0o120000;
/** Paths in messages are cut to this length, so one absurd name cannot flood the build log. */
const MAX_PATH_IN_MESSAGE = 200;

/** What the check has seen so far. */
interface Tally {
  fileCount: number;
  declaredBytes: number;
  compressedBytes: number;
  fileKeys: Set<string>;
  folderKeys: Set<string>;
  /** Files that are not OS leftovers, and which of them are archives. */
  contentFiles: number;
  archiveFiles: string[];
}

/** Checks the archive at `archivePath` against every "before extracting" rule. Never throws for bad input. */
export async function checkArchive(
  archivePath: string,
  limits: ArchiveLimits,
): Promise<ArchiveCheckResult> {
  let zip: ZipFile;
  try {
    zip = await openZip(archivePath);
  } catch (error) {
    return unreadable(error);
  }
  try {
    if (zip.entryCount > limits.maxFileCount) {
      return refuse(
        'TOO_MANY_FILES',
        `The archive has ${String(zip.entryCount)} entries; the limit is ${String(limits.maxFileCount)}.`,
      );
    }
    if (zip.entryCount > 0 && !(await startsWithAnEntry(archivePath))) {
      return refuse(
        'INVALID_ARCHIVE',
        'The file has other data in front of the ZIP archive (a self-extracting program, an image or a page). Upload a plain ZIP file.',
      );
    }
    const tally: Tally = {
      fileCount: 0,
      declaredBytes: 0,
      compressedBytes: 0,
      fileKeys: new Set(),
      folderKeys: new Set(),
      contentFiles: 0,
      archiveFiles: [],
    };
    for await (const entry of zip.eachEntry()) {
      const refusal = checkEntry(entry, tally, limits);
      if (refusal !== undefined) {
        return refusal;
      }
    }
    return checkWholeArchive(tally, limits);
  } catch (error) {
    return unreadable(error);
  } finally {
    zip.close();
  }
}

/**
 * True when the file starts with its first entry. ZIP readers find an archive from its end, so a file can
 * be an image or a web page and an archive at once (a polyglot, P8-BE-02); a build must be only an archive.
 */
async function startsWithAnEntry(archivePath: string): Promise<boolean> {
  const file = await open(archivePath, 'r');
  try {
    const start = Buffer.alloc(LOCAL_FILE_HEADER.length);
    const { bytesRead } = await file.read(start, 0, start.length, 0);
    return bytesRead === start.length && start.equals(LOCAL_FILE_HEADER);
  } finally {
    await file.close();
  }
}

function checkEntry(entry: Entry, tally: Tally, limits: ArchiveLimits): Refusal | undefined {
  if ((entry.generalPurposeBitFlag & FLAG_ENCRYPTED) !== 0) {
    return encrypted();
  }
  const name = decodeEntryName(entry.fileNameRaw);
  if (name === undefined) {
    return refuse(
      'UNSAFE_PATH',
      'A file name in the archive is not valid UTF-8. Create the ZIP again with a tool that saves UTF-8 names.',
    );
  }
  const normalised = normaliseBuildPath(name);
  if (!normalised.ok) {
    return refuse('UNSAFE_PATH', `The path ${quoted(name)} ${normalised.problem}.`);
  }
  const fileType = (entry.externalFileAttributes >>> 16) & FILE_TYPE_BITS;
  if (fileType !== 0 && fileType !== REGULAR_FILE && fileType !== FOLDER) {
    const kind = fileType === SYMBOLIC_LINK ? 'a symbolic link' : 'a device, pipe or socket';
    return refuse(
      'UNSAFE_PATH',
      `${quoted(name)} is ${kind}. Builds may contain only files and folders.`,
    );
  }
  const { path } = normalised;
  if (normalised.isDirectory || fileType === FOLDER) {
    return path === '' ? undefined : addFolder(path, tally);
  }
  return addFile(entry, path, tally, limits);
}

function addFolder(path: string, tally: Tally): Refusal | undefined {
  const key = buildPathKey(path);
  if (tally.fileKeys.has(key)) {
    return refuse('UNSAFE_PATH', `${quoted(path)} is both a file and a folder.`);
  }
  const parentRefusal = addParentFolders(path, tally);
  if (parentRefusal !== undefined) {
    return parentRefusal;
  }
  // A folder listed twice is harmless: it is created once.
  tally.folderKeys.add(key);
  return undefined;
}

function addFile(
  entry: Entry,
  path: string,
  tally: Tally,
  limits: ArchiveLimits,
): Refusal | undefined {
  if (entry.compressionMethod !== METHOD_STORE && entry.compressionMethod !== METHOD_DEFLATE) {
    return refuse(
      'INVALID_ARCHIVE',
      `${quoted(path)} uses a compression method we cannot read (method ${String(entry.compressionMethod)}). Use the standard ZIP "deflate" method.`,
    );
  }
  const key = buildPathKey(path);
  if (tally.fileKeys.has(key)) {
    return refuse(
      'UNSAFE_PATH',
      `${quoted(path)} is in the archive twice (names that differ only in upper and lower case count as the same).`,
    );
  }
  if (tally.folderKeys.has(key)) {
    return refuse('UNSAFE_PATH', `${quoted(path)} is both a file and a folder.`);
  }
  const parentRefusal = addParentFolders(path, tally);
  if (parentRefusal !== undefined) {
    return parentRefusal;
  }
  tally.fileKeys.add(key);

  const size = entry.uncompressedSize;
  if (size > limits.maxSingleFileBytes) {
    return refuse(
      'ARCHIVE_TOO_LARGE',
      `${quoted(path)} is ${megabytes(size)}; a single file may be at most ${megabytes(limits.maxSingleFileBytes)}.`,
    );
  }
  if (isBombRatio(size, entry.compressedSize, limits)) {
    return refuse(
      'ZIP_BOMB_SUSPECTED',
      `${quoted(path)} would grow more than ${String(limits.maxCompressionRatio)} times when extracted, so the archive is treated as a ZIP bomb.`,
    );
  }
  tally.fileCount += 1;
  tally.declaredBytes += size;
  tally.compressedBytes += entry.compressedSize;
  if (tally.declaredBytes > limits.maxExtractedBytes) {
    return tooLargeInTotal(limits);
  }
  if (!isOsLeftover(path)) {
    tally.contentFiles += 1;
    if (isArchiveFile(path)) {
      tally.archiveFiles.push(path);
    }
  }
  return undefined;
}

/** Records the folders a path implies; refuses when one of them is already a file. */
function addParentFolders(path: string, tally: Tally): Refusal | undefined {
  for (const folder of parentFoldersOf(path)) {
    const key = buildPathKey(folder);
    if (tally.fileKeys.has(key)) {
      return refuse('UNSAFE_PATH', `${quoted(folder)} is both a file and a folder.`);
    }
    tally.folderKeys.add(key);
  }
  return undefined;
}

function checkWholeArchive(tally: Tally, limits: ArchiveLimits): ArchiveCheckResult {
  if (isBombRatio(tally.declaredBytes, tally.compressedBytes, limits)) {
    return refuse(
      'ZIP_BOMB_SUSPECTED',
      `The archive would grow more than ${String(limits.maxCompressionRatio)} times when extracted, so it is treated as a ZIP bomb.`,
    );
  }
  if (tally.contentFiles === 0) {
    return refuse('INVALID_ARCHIVE', 'The archive has no files.');
  }
  if (tally.archiveFiles.length === tally.contentFiles) {
    return refuse(
      'UNSAFE_FILE_TYPE',
      `The archive holds only other archives (${tally.archiveFiles.slice(0, 3).map(quoted).join(', ')}). Archives inside a build are never extracted: upload the game's own files.`,
    );
  }
  return { ok: true, fileCount: tally.fileCount, declaredBytes: tally.declaredBytes };
}

function isBombRatio(
  declaredBytes: number,
  compressedBytes: number,
  limits: ArchiveLimits,
): boolean {
  return (
    declaredBytes >= RATIO_CHECK_MIN_BYTES &&
    declaredBytes > compressedBytes * limits.maxCompressionRatio
  );
}

/** A ZIP that cannot be read: not a ZIP, cut short, split over several disks, or strongly encrypted. */
function unreadable(error: unknown): Refusal {
  const reason = error instanceof Error ? error.message : '';
  if (reason.includes('multi-disk')) {
    return refuse(
      'INVALID_ARCHIVE',
      'The archive is split over several parts. Upload it as one ZIP file.',
    );
  }
  if (reason.includes('encryption')) {
    return encrypted();
  }
  return refuse(
    'INVALID_ARCHIVE',
    'The file is not a ZIP archive we can read: it may be another format, damaged, or cut short.',
  );
}

function encrypted(): Refusal {
  return refuse(
    'INVALID_ARCHIVE',
    'The archive is password-protected. Upload a ZIP without a password.',
  );
}

function tooLargeInTotal(limits: ArchiveLimits): Refusal {
  return refuse(
    'ARCHIVE_TOO_LARGE',
    `The files in the archive add up to more than ${megabytes(limits.maxExtractedBytes)}, the limit for one build.`,
  );
}

function refuse(code: ArchiveCheckCode, message: string): Refusal {
  return { ok: false, code, message };
}

function quoted(path: string): string {
  const shortened =
    path.length > MAX_PATH_IN_MESSAGE ? `${path.slice(0, MAX_PATH_IN_MESSAGE)}…` : path;
  return JSON.stringify(shortened);
}

function megabytes(bytes: number): string {
  return `${String(Math.ceil(bytes / (1024 * 1024)))} MB`;
}
