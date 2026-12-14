/**
 * The Godot sample build (P2-PL-02): the official Pong demo (`samples/godot-pong/`) exported for the web by
 * the official Godot editor, as a ZIP a test can upload.
 *
 * Nothing here is committed but the demo. The editor and the web export template come from the Godot
 * release on GitHub and are checked against pinned hashes: the editor against the release's own SHA-512
 * list, and the web template (`templates/web_nothreads_release.zip`, read with HTTP range requests from
 * the 1.3 GB template archive, so only its 10 MB are downloaded) against the SHA-256 we recorded. Everything
 * is kept in `generated/godot/`, so the work is done once per machine (about 80 MB of downloads and a few
 * seconds of export). Several test processes may ask at once: one builds, the others wait for its file.
 *
 * The editor is the Linux x86-64 one, so the sample is built there only (`GODOT_SAMPLE_SUPPORTED`).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { GENERATED_FOLDER } from './generate.js';
import { readZipDirectory, readZipEntry } from './read-zip.js';
import { folderFiles, SAMPLES_FOLDER } from './samples.js';
import { createZip } from './zip-writer.js';

export const GODOT_VERSION = '4.8';
const RELEASE_URL = `https://github.com/godotengine/godot-builds/releases/download/${GODOT_VERSION}-stable`;
const EDITOR = {
  file: `Godot_v${GODOT_VERSION}-stable_linux.x86_64.zip`,
  binary: `Godot_v${GODOT_VERSION}-stable_linux.x86_64`,
  /** From the release's `SHA512-SUMS.txt`. */
  sha512:
    '3b56f9fe8f0ea24c9af9ed820d6f7897664aef4aa0fba5fa8cfc2ed6022782bba1a7a1ca69b940e680b0e942b3e154c651db1609c9eb9c96f31f2fad8352193b',
};
const TEMPLATE = {
  archive: `Godot_v${GODOT_VERSION}-stable_export_templates.tpz`,
  member: 'templates/web_nothreads_release.zip',
  file: 'web_nothreads_release.zip',
  /** Recorded when the sample was first built (2026-12-14). */
  sha256: 'db4f4b1b66353f7e33e0f190dc2e608e50970a1995e8ad9628e8d2852e57105a',
};
const USER_AGENT = 'ZappyoFixtures/1.0';

/** The editor runs on Linux x86-64 only. */
export const GODOT_SAMPLE_SUPPORTED = process.platform === 'linux' && process.arch === 'x64';

const PROJECT_FOLDER = join(SAMPLES_FOLDER, 'godot-pong');
const GODOT_FOLDER = join(GENERATED_FOLDER, 'godot');
/** Another process building the sample longer than this has died, and its lock is taken over. */
const STALE_LOCK_MS = 15 * 60_000;

/** The path of `sample-godot-pong.zip`, built first if this machine does not have it yet. */
export function godotSamplePath(): string {
  if (!GODOT_SAMPLE_SUPPORTED) {
    throw new Error('The Godot sample is built with the Linux x86-64 Godot editor; run it there.');
  }
  // The name carries a hash of what goes in, so a changed demo or version is built again.
  const target = join(GODOT_FOLDER, `sample-godot-pong-${inputsHash()}.zip`);
  mkdirSync(GODOT_FOLDER, { recursive: true });
  const lock = join(GODOT_FOLDER, 'build.lock');
  while (!existsSync(target)) {
    if (takeLock(lock)) {
      try {
        if (!existsSync(target)) {
          buildSample(target);
        }
      } finally {
        rmSync(lock, { recursive: true, force: true });
      }
    } else {
      sleep(1_000);
    }
  }
  return target;
}

function inputsHash(): string {
  const hash = createHash('sha256').update(`${GODOT_VERSION} ${TEMPLATE.sha256}\n`);
  for (const file of folderFiles(PROJECT_FOLDER)) {
    hash.update(`${file.path}\n`).update(file.data ?? '');
  }
  return hash.digest('hex').slice(0, 12);
}

function takeLock(lock: string): boolean {
  try {
    mkdirSync(lock);
    return true;
  } catch {
    const since = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
    if (since !== undefined && Date.now() - since > STALE_LOCK_MS) {
      rmSync(lock, { recursive: true, force: true });
    }
    return false;
  }
}

function sleep(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function buildSample(target: string): void {
  const editor = editorBinary();
  const template = webTemplate();
  const work = mkdtempSync(join(GODOT_FOLDER, 'work-'));
  try {
    // Godot looks for templates in its data folder; a private one keeps the machine's own Godot apart.
    const data = join(work, 'data');
    const templates = join(data, 'godot', 'export_templates', `${GODOT_VERSION}.stable`);
    mkdirSync(templates, { recursive: true });
    cpSync(template, join(templates, TEMPLATE.file));
    const project = join(work, 'project');
    cpSync(PROJECT_FOLDER, project, { recursive: true });
    const output = join(work, 'output');
    mkdirSync(output);
    const environment = {
      // eslint-disable-next-line no-restricted-properties -- the editor needs the machine's PATH and locale
      ...process.env,
      HOME: work,
      XDG_DATA_HOME: data,
      XDG_CONFIG_HOME: join(work, 'config'),
      XDG_CACHE_HOME: join(work, 'cache'),
    };
    const run = (...args: string[]): void => {
      execFileSync(editor, ['--headless', '--path', project, ...args], {
        env: environment,
        stdio: 'pipe',
        timeout: 5 * 60_000,
      });
    };
    run('--import');
    run('--export-release', 'Web', join(output, 'index.html'));
    const files = folderFiles(output);
    if (!files.some((file) => file.path === 'index.pck')) {
      throw new Error('The Godot export wrote no index.pck.');
    }
    writeFileSync(`${target}.tmp`, createZip(files));
    renameSync(`${target}.tmp`, target);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The Godot editor, downloaded, checked and unpacked once. */
function editorBinary(): string {
  const binary = join(GODOT_FOLDER, EDITOR.binary);
  if (existsSync(binary)) {
    return binary;
  }
  const archivePath = join(GODOT_FOLDER, EDITOR.file);
  execFileSync('curl', [
    '-sSLf',
    '-A',
    USER_AGENT,
    '-o',
    archivePath,
    `${RELEASE_URL}/${EDITOR.file}`,
  ]);
  const archive = readFileSync(archivePath);
  const sha512 = createHash('sha512').update(archive).digest('hex');
  if (sha512 !== EDITOR.sha512) {
    rmSync(archivePath);
    throw new Error(`${EDITOR.file} does not match the release's SHA-512.`);
  }
  const entry = readZipDirectory(archive)?.find((item) => item.path === EDITOR.binary);
  if (entry === undefined) {
    throw new Error(`${EDITOR.file} holds no ${EDITOR.binary}.`);
  }
  writeFileSync(`${binary}.tmp`, readZipEntry(archive, entry));
  chmodSync(`${binary}.tmp`, 0o755);
  renameSync(`${binary}.tmp`, binary);
  rmSync(archivePath);
  return binary;
}

/** The web export template, read out of the remote template archive once and checked. */
function webTemplate(): string {
  const path = join(GODOT_FOLDER, TEMPLATE.file);
  if (existsSync(path)) {
    return path;
  }
  const bytes = remoteZipMember(`${RELEASE_URL}/${TEMPLATE.archive}`, TEMPLATE.member);
  if (createHash('sha256').update(bytes).digest('hex') !== TEMPLATE.sha256) {
    throw new Error(`${TEMPLATE.member} does not match its recorded SHA-256.`);
  }
  writeFileSync(`${path}.tmp`, bytes);
  renameSync(`${path}.tmp`, path);
  return path;
}

function fetchRange(url: string, start: number, end: number): Buffer {
  const bytes = execFileSync(
    'curl',
    ['-sSLf', '-A', USER_AGENT, '-r', `${String(start)}-${String(end)}`, url],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (bytes.length !== end - start + 1) {
    throw new Error(`${url} did not answer the byte range ${String(start)}-${String(end)}.`);
  }
  return bytes;
}

function remoteSize(url: string): number {
  const headers = execFileSync('curl', ['-sSIL', '-A', USER_AGENT, url], { encoding: 'utf8' });
  const sizes = [...headers.matchAll(/^content-length:\s*(\d+)/gimu)].map((match) =>
    Number(match[1]),
  );
  const size = sizes.at(-1);
  if (size === undefined) {
    throw new Error(`${url} gave no size.`);
  }
  return size;
}

/** One file of a remote ZIP (no ZIP64), from its central directory and two range requests. */
function remoteZipMember(url: string, name: string): Buffer {
  const size = remoteSize(url);
  const tail = fetchRange(url, size - 65_536, size - 1);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) {
    throw new Error(`${url} has no end of central directory.`);
  }
  const directorySize = tail.readUInt32LE(end + 12);
  const directoryOffset = tail.readUInt32LE(end + 16);
  const directory = fetchRange(url, directoryOffset, directoryOffset + directorySize - 1);
  for (let position = 0; position < directory.length;) {
    const nameLength = directory.readUInt16LE(position + 28);
    const extraLength = directory.readUInt16LE(position + 30);
    const commentLength = directory.readUInt16LE(position + 32);
    if (directory.toString('utf8', position + 46, position + 46 + nameLength) === name) {
      const method = directory.readUInt16LE(position + 10);
      const compressedSize = directory.readUInt32LE(position + 20);
      const offset = directory.readUInt32LE(position + 42);
      const local = fetchRange(url, offset, offset + 29);
      const start = offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      const stored = fetchRange(url, start, start + compressedSize - 1);
      return method === 8 ? inflateRawSync(stored) : stored;
    }
    position += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`${url} holds no ${name}.`);
}
