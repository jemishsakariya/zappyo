/**
 * The `DOWNLOAD` stage (kyp/backend/game-pipeline.md section 5): copies the upload from the quarantine
 * bucket into the build's private work folder.
 *
 * - A ZIP upload becomes `upload.zip`; its SHA-256 is checked against the declared checksum, when one was
 *   given (`CHECKSUM_MISMATCH`).
 * - A folder upload is copied file by file into `files/`, each checked against its manifest size. It has
 *   no archive to check or extract, so this stage also writes `extracted.json`: OS leftovers are left out
 *   and a single wrapping folder (browsers put the chosen folder's name first) is removed, as
 *   `extractArchive` does.
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { StorageError, storageKeys, type Storage } from '@zappyo/storage';
import { isOsLeftover, type FolderManifestEntry } from '@zappyo/validation';

import { resolveInside } from '../zip-safety/index.js';
import { emptyFolder, writeRecord, type ExtractedState, type WorkFolder } from '../work-folder.js';

import { failed } from './build-failure.js';
import { nestedRootOf } from './extract.js';

export interface UploadToDownload {
  uploadSessionId: string;
  kind: 'ZIP' | 'FOLDER';
  /** Folder uploads: the checked manifest. */
  manifest: readonly FolderManifestEntry[];
  /** ZIP uploads: the checksum the browser declared, if any. */
  declaredChecksumSha256: string | null;
}

const GONE_MESSAGE =
  'The uploaded files are no longer in quarantine, so the build cannot be processed. Upload it again.';

export async function downloadUpload(
  storage: Storage,
  upload: UploadToDownload,
  work: WorkFolder,
  signal: AbortSignal,
): Promise<void> {
  await emptyFolder(work.root);
  if (upload.kind === 'FOLDER') {
    await downloadFolder(storage, upload, work, signal);
    return;
  }
  const { bytes, sha256 } = await copyObject(
    storage,
    storageKeys.uploadArchive(upload.uploadSessionId),
    work.archive,
  );
  const declared = upload.declaredChecksumSha256;
  if (declared !== null && declared.toLowerCase() !== sha256) {
    throw failed(
      'CHECKSUM_MISMATCH',
      `The uploaded file (${String(bytes)} bytes) does not match the checksum given when the upload started. Upload it again.`,
    );
  }
}

async function downloadFolder(
  storage: Storage,
  upload: UploadToDownload,
  work: WorkFolder,
  signal: AbortSignal,
): Promise<void> {
  const kept = upload.manifest.filter((entry) => !isOsLeftover(entry.relativePath));
  const skipped = upload.manifest
    .filter((entry) => isOsLeftover(entry.relativePath))
    .map((entry) => entry.relativePath);
  const strippedRoot = nestedRootOf(kept.map((entry) => entry.relativePath));
  const files: ExtractedState['files'] = [];
  for (const entry of kept) {
    signal.throwIfAborted();
    const path =
      strippedRoot === null
        ? entry.relativePath
        : entry.relativePath.slice(strippedRoot.length + 1);
    const target = resolveInside(work.files, path);
    await mkdir(dirname(target), { recursive: true });
    const { bytes } = await copyObject(
      storage,
      storageKeys.uploadFile(upload.uploadSessionId, entry.relativePath),
      target,
    );
    if (bytes !== entry.sizeBytes) {
      throw failed(
        'CHECKSUM_MISMATCH',
        `The file ${JSON.stringify(entry.relativePath)} changed after it was uploaded. Upload the folder again.`,
      );
    }
    files.push({ path, sizeBytes: bytes });
  }
  const state: ExtractedState = { files, skipped, strippedRoot };
  await writeRecord(work.extracted, state);
}

/** Streams one quarantine object to a local file, counting and hashing it on the way. */
async function copyObject(
  storage: Storage,
  key: string,
  target: string,
): Promise<{ bytes: number; sha256: string }> {
  let source: Readable;
  try {
    source = await storage.getObjectStream('quarantine', key);
  } catch (error) {
    if (error instanceof StorageError && error.code === 'NOT_FOUND') {
      throw failed('STORAGE_UNAVAILABLE', GONE_MESSAGE);
    }
    throw error;
  }
  const hash = createHash('sha256');
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  await pipeline(source, counter, createWriteStream(target));
  return { bytes, sha256: hash.digest('hex') };
}
