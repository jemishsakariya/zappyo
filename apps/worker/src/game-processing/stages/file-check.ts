/**
 * The `FILE_CHECK` stage (kyp/backend/game-pipeline.md section 6, "After extracting"): looks at every
 * extracted file and fills the file part of the build's `scan_result`.
 *
 * - Forbidden file types (a setting) and executables found by their first bytes reject the build
 *   (`UNSAFE_FILE_TYPE`), whatever the file is called.
 * - Unknown extensions are allowed and listed.
 * - JavaScript and HTML go through the script heuristics. Advisory findings are only listed; a finding on
 *   the "always block" list rejects the build (`MALWARE_DETECTED`).
 *
 * The malware part of the scan result comes from ClamAV, in its own step.
 */
import { open, readFile } from 'node:fs/promises';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import type { BuildErrorCode, ScanFinding, ScanResult } from '@zappyo/validation';

import { scanScriptText } from '../../security-scanning/script-heuristics.js';
import { resolveInside } from '../zip-safety/index.js';

import type { ExtractedFile } from './extract.js';

/** The scan result's lists hold at most this many entries; the verdict still counts every file. */
const MAX_LISTED = 500;
/** Scripts larger than this (after decompressing) are not searched: no honest game script is this big. */
const MAX_SCRIPT_BYTES = 32 * 1024 * 1024;
const SCRIPT_EXTENSIONS = ['.js', '.mjs', '.cjs'];
const HTML_EXTENSIONS = ['.html', '.htm'];

export interface FileCheckOptions {
  /** From the `uploads` settings group: lowercase extensions with their dot. */
  forbiddenFileExtensions: readonly string[];
  /** Whether our content-type map knows the file's type; others are listed as unknown. */
  isKnownFileType: (path: string) => boolean;
  /** The game's network allowlist: hosts it may load code from. */
  allowedScriptHosts: readonly string[];
}

export type FileCheckResult = Pick<
  ScanResult,
  'forbiddenFiles' | 'unknownFileTypes' | 'findings'
> & {
  /** Why the build is refused, or `null` when the files pass. */
  rejection: {
    code: Extract<BuildErrorCode, 'UNSAFE_FILE_TYPE' | 'MALWARE_DETECTED'>;
    message: string;
  } | null;
};

type ProgramKind = 'a Windows program' | 'a Linux program' | 'a macOS program';

/** Checks the extracted `files` inside `folder`. Throws only for disk errors. */
export async function checkFiles(
  folder: string,
  files: readonly ExtractedFile[],
  options: FileCheckOptions,
): Promise<FileCheckResult> {
  const context = {
    allowedScriptHosts: new Set(options.allowedScriptHosts.map((host) => host.toLowerCase())),
  };
  const forbidden: { path: string; reason: string }[] = [];
  const unknownFileTypes: string[] = [];
  const findings: ScanFinding[] = [];

  for (const file of files) {
    const target = resolveInside(folder, file.path);
    const extension = forbiddenExtensionOf(file.path, options.forbiddenFileExtensions);
    const program = programKindOf(await firstBytesOf(target));
    if (extension !== undefined) {
      forbidden.push({
        path: file.path,
        reason: `is a server-side script or program (${extension})`,
      });
    } else if (program !== undefined) {
      forbidden.push({ path: file.path, reason: `is ${program}, whatever its name says` });
    }
    if (!options.isKnownFileType(file.path)) {
      unknownFileTypes.push(file.path);
    }
    const kind = scriptKindOf(file.path);
    if (kind !== undefined && file.sizeBytes <= MAX_SCRIPT_BYTES) {
      const text = await scriptTextOf(target, file.path);
      if (text !== undefined) {
        findings.push(...scanScriptText(file.path, kind, text, context));
      }
    }
  }

  return {
    forbiddenFiles: forbidden.slice(0, MAX_LISTED).map((item) => item.path),
    unknownFileTypes: unknownFileTypes.slice(0, MAX_LISTED),
    findings: findings.slice(0, MAX_LISTED),
    rejection: rejectionOf(forbidden, findings),
  };
}

function rejectionOf(
  forbidden: readonly { path: string; reason: string }[],
  findings: readonly ScanFinding[],
): FileCheckResult['rejection'] {
  const [firstForbidden] = forbidden;
  if (firstForbidden !== undefined) {
    const others = forbidden.length > 1 ? ` (and ${String(forbidden.length - 1)} more)` : '';
    return {
      code: 'UNSAFE_FILE_TYPE',
      message: `${quoted(firstForbidden.path)} ${firstForbidden.reason}${others}. Builds may not contain server-side scripts or programs.`,
    };
  }
  const blocking = findings.find((finding) => finding.severity === 'BLOCK');
  if (blocking !== undefined) {
    return { code: 'MALWARE_DETECTED', message: `${quoted(blocking.path)}: ${blocking.message}` };
  }
  return null;
}

function forbiddenExtensionOf(path: string, extensions: readonly string[]): string | undefined {
  const lowerPath = path.toLowerCase();
  return extensions.find((extension) => lowerPath.endsWith(extension));
}

/** Windows (PE), Linux (ELF) and macOS (Mach-O) programs, by their first bytes. */
export function programKindOf(head: Buffer): ProgramKind | undefined {
  if (isPortableExecutable(head)) {
    return 'a Windows program';
  }
  if (head.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
    return 'a Linux program';
  }
  const magic = head.length >= 4 ? head.readUInt32BE(0) : 0;
  // 32- and 64-bit, both byte orders, and the "fat" universal binary.
  const machOMagics = [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe];
  return machOMagics.includes(magic) ? 'a macOS program' : undefined;
}

/** `MZ`, and the PE signature where the DOS header says it is: "MZ" alone starts plenty of harmless text. */
function isPortableExecutable(head: Buffer): boolean {
  if (head.length < 0x40 || head.toString('latin1', 0, 2) !== 'MZ') {
    return false;
  }
  const peOffset = head.readUInt32LE(0x3c);
  return (
    peOffset + 4 <= head.length && head.toString('latin1', peOffset, peOffset + 4) === 'PE\0\0'
  );
}

/** Enough of the start of a file for `programKindOf`: the PE header sits within the first kilobyte. */
async function firstBytesOf(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** `script`, `html`, or nothing, looking through a `.gz` or `.br` ending (`game.framework.js.br`). */
function scriptKindOf(path: string): 'script' | 'html' | undefined {
  const lowerPath = path.toLowerCase().replace(/\.(?:gz|br)$/u, '');
  if (SCRIPT_EXTENSIONS.some((extension) => lowerPath.endsWith(extension))) {
    return 'script';
  }
  return HTML_EXTENSIONS.some((extension) => lowerPath.endsWith(extension)) ? 'html' : undefined;
}

/** The file's text, decompressed when it is pre-compressed. `undefined` when it cannot be decompressed. */
async function scriptTextOf(target: string, path: string): Promise<string | undefined> {
  const bytes = await readFile(target);
  const lowerPath = path.toLowerCase();
  try {
    if (lowerPath.endsWith('.gz')) {
      return gunzipSync(bytes, { maxOutputLength: MAX_SCRIPT_BYTES }).toString('utf8');
    }
    if (lowerPath.endsWith('.br')) {
      return brotliDecompressSync(bytes, { maxOutputLength: MAX_SCRIPT_BYTES }).toString('utf8');
    }
  } catch {
    return undefined;
  }
  return bytes.toString('utf8');
}

function quoted(path: string): string {
  return JSON.stringify(path.length > 200 ? `${path.slice(0, 200)}…` : path);
}
