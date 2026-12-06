/**
 * The `EXTRACT` stage (kyp/backend/game-pipeline.md section 6, "While extracting"): writes every file of a
 * checked archive into the job's own empty folder.
 *
 * The sizes in the ZIP are never trusted: real bytes are counted while they stream, and a file stops the
 * moment it holds more than it declared (`evil-lying-sizes.zip`). Every target path is built with the same
 * rules the archive check used, then checked once more to be inside the folder. A single top-level folder
 * that holds everything is removed from the paths, and operating-system leftovers are skipped.
 *
 * Run `checkArchive` first. On a refusal the folder may hold some files; the caller deletes it.
 */
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';

import {
  isOsLeftover,
  normaliseBuildPath,
  type BuildErrorCode,
  type UploadsSettings,
} from '@zappyo/validation';
import type { Entry, ZipFile } from 'yauzl';

import { decodeEntryName, openZip, resolveInside } from '../zip-safety/index.js';

/** Files are readable by everyone and executable by no one; folders can be entered. */
const FILE_MODE = 0o644;
const FOLDER_MODE = 0o755;
const FLAG_ENCRYPTED = 0x1;

export type ExtractLimits = Pick<UploadsSettings, 'maxExtractedBytes'>;

export type ExtractCode = Extract<
  BuildErrorCode,
  'INVALID_ARCHIVE' | 'ARCHIVE_TOO_LARGE' | 'ZIP_BOMB_SUSPECTED' | 'UNSAFE_PATH'
>;

export interface ExtractedFile {
  /** The path inside the build, after a nested root folder is removed. */
  path: string;
  sizeBytes: number;
}

export type ExtractResult =
  | {
      ok: true;
      files: ExtractedFile[];
      /** The top-level folder removed from every path, or `null` when the files were already at the root. */
      strippedRoot: string | null;
      /** Operating-system leftovers that were not extracted, for the build log. */
      skipped: string[];
      totalBytes: number;
    }
  | { ok: false; code: ExtractCode; message: string };

interface ExtractOptions {
  /** Checked between files: a cancelled build stops at the next file. */
  signal?: AbortSignal;
}

/** One archive file still to write, with its path inside the build. */
interface PlannedFile {
  entry: Entry;
  path: string;
}

/** A rule broken while extracting. Thrown inside the streams, turned into a result at the top. */
class ExtractRefusal extends Error {
  constructor(
    readonly code: ExtractCode,
    message: string,
  ) {
    super(message);
    this.name = 'ExtractRefusal';
  }
}

/** Extracts the archive at `archivePath` into `folder`, which must exist and be empty. */
export async function extractArchive(
  archivePath: string,
  folder: string,
  limits: ExtractLimits,
  options: ExtractOptions = {},
): Promise<ExtractResult> {
  let zip: ZipFile;
  try {
    zip = await openZip(archivePath);
  } catch {
    return refuse('INVALID_ARCHIVE', 'The file is not a ZIP archive we can read.');
  }
  try {
    const { planned, skipped } = await planFiles(zip);
    const strippedRoot = nestedRootOf(planned.map((file) => file.path));
    const files: ExtractedFile[] = [];
    let totalBytes = 0;
    for (const file of planned) {
      options.signal?.throwIfAborted();
      const path = strippedRoot === null ? file.path : file.path.slice(strippedRoot.length + 1);
      const sizeBytes = await writeFile(zip, file.entry, path, folder, {
        totalBytesSoFar: totalBytes,
        limits,
      });
      totalBytes += sizeBytes;
      files.push({ path, sizeBytes });
    }
    return { ok: true, files, strippedRoot, skipped, totalBytes };
  } catch (error) {
    if (error instanceof ExtractRefusal) {
      return refuse(error.code, error.message);
    }
    if (isZipDataError(error)) {
      return refuse(
        'INVALID_ARCHIVE',
        'The archive is damaged: a file inside it cannot be read back. Create the ZIP again.',
      );
    }
    throw error;
  } finally {
    zip.close();
  }
}

/**
 * The folder every path starts with, when there is exactly one and every file sits inside it
 * (`racing-game/index.html`). `null` otherwise.
 */
export function nestedRootOf(paths: readonly string[]): string | null {
  const [first] = paths;
  if (first === undefined) {
    return null;
  }
  const root = first.split('/')[0] ?? '';
  const isShared = paths.every((path) => path.startsWith(`${root}/`));
  return isShared ? root : null;
}

/** Reads the directory: the files to write with their safe paths, and the leftovers to skip. */
async function planFiles(zip: ZipFile): Promise<{ planned: PlannedFile[]; skipped: string[] }> {
  const planned: PlannedFile[] = [];
  const skipped: string[] = [];
  for await (const entry of zip.eachEntry()) {
    const name = decodeEntryName(entry.fileNameRaw);
    const normalised = name === undefined ? undefined : normaliseBuildPath(name);
    if (normalised?.ok !== true) {
      throw new ExtractRefusal('UNSAFE_PATH', 'The archive has an unsafe path; check it first.');
    }
    if (normalised.isDirectory) {
      // Folders are made as files need them, so an empty folder is not recreated.
      continue;
    }
    if ((entry.generalPurposeBitFlag & FLAG_ENCRYPTED) !== 0) {
      throw new ExtractRefusal('INVALID_ARCHIVE', 'The archive is password-protected.');
    }
    if (isOsLeftover(normalised.path)) {
      skipped.push(normalised.path);
    } else {
      planned.push({ entry, path: normalised.path });
    }
  }
  return { planned, skipped };
}

async function writeFile(
  zip: ZipFile,
  entry: Entry,
  path: string,
  folder: string,
  budget: { totalBytesSoFar: number; limits: ExtractLimits },
): Promise<number> {
  let target: string;
  try {
    target = resolveInside(folder, path);
  } catch {
    throw new ExtractRefusal(
      'UNSAFE_PATH',
      `${quoted(path)} does not stay inside the build folder.`,
    );
  }
  await mkdir(dirname(target), { recursive: true, mode: FOLDER_MODE });
  const counter = new ByteCounter(path, entry, budget);
  const source = await zip.openReadStreamPromise(entry);
  try {
    // `wx` never replaces or follows anything already at the target.
    await pipeline(source, counter, createWriteStream(target, { flags: 'wx', mode: FILE_MODE }));
  } catch (error) {
    if (isAlreadyThere(error)) {
      throw new ExtractRefusal('UNSAFE_PATH', `${quoted(path)} is in the archive twice.`);
    }
    throw error;
  }
  counter.assertComplete();
  return counter.bytes;
}

/** Counts the real bytes of one file as they stream, and checks them against what the archive declared. */
class ByteCounter extends Transform {
  bytes = 0;
  private crc = 0;

  constructor(
    private readonly path: string,
    private readonly entry: Entry,
    private readonly budget: { totalBytesSoFar: number; limits: ExtractLimits },
  ) {
    super();
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
    this.bytes += chunk.length;
    if (this.bytes > this.entry.uncompressedSize) {
      done(
        new ExtractRefusal(
          'ZIP_BOMB_SUSPECTED',
          `${quoted(this.path)} holds more data than the archive declares, so the archive is treated as a ZIP bomb.`,
        ),
      );
      return;
    }
    if (this.budget.totalBytesSoFar + this.bytes > this.budget.limits.maxExtractedBytes) {
      done(
        new ExtractRefusal(
          'ARCHIVE_TOO_LARGE',
          'The extracted files add up to more than the limit for one build.',
        ),
      );
      return;
    }
    this.crc = crc32(chunk, this.crc);
    done(null, chunk);
  }

  /** After the last byte: the file must be exactly as long as declared, with the declared checksum. */
  assertComplete(): void {
    if (this.bytes !== this.entry.uncompressedSize || this.crc !== this.entry.crc32) {
      throw new ExtractRefusal(
        'INVALID_ARCHIVE',
        `${quoted(this.path)} is damaged: its content does not match the archive's record of it.`,
      );
    }
  }
}

/**
 * The archive's data cannot be read: a zlib error (`Z_…` codes) or one of yauzl's plain errors (a bad local
 * header, data past the end of the file). Disk and system errors (`syscall`), cancellation and bugs
 * (`TypeError` and the like) are not, and are thrown on.
 */
function isZipDataError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = 'code' in error ? error.code : undefined;
  if (typeof code === 'string') {
    return code.startsWith('Z_');
  }
  return Object.getPrototypeOf(error) === Error.prototype && !('syscall' in error);
}

function isAlreadyThere(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

function refuse(code: ExtractCode, message: string): ExtractResult {
  return { ok: false, code, message };
}

function quoted(path: string): string {
  return JSON.stringify(path.length > 200 ? `${path.slice(0, 200)}…` : path);
}
