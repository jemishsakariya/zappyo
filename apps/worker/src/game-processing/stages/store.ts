/**
 * The `STORE` stage (kyp/backend/game-pipeline.md section 10): puts every file in the games bucket under
 * `games/{gameKey}/builds/{buildId}/<path>` with the headers it is served with and its SHA-256.
 *
 * Resumable: a file already stored with the same size, checksum and headers is skipped, so a rerun
 * uploads nothing twice. Files go up a few at a time; between batches the job checks for cancel and
 * shutdown and saves the progress.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';

import { storageKeys, type Storage } from '@zappyo/storage';

import {
  FIRST_BYTES_LENGTH,
  gameFileHeaders,
  needsFirstBytes,
  type GameFileHeaders,
} from '../content-headers/index.js';
import type { ExtractedState, StoredFile } from '../work-folder.js';
import { resolveInside } from '../zip-safety/index.js';

/** Files checked between two progress saves and cancel checks. */
export const STORE_BATCH_SIZE = 50;
/** Files sent to storage at the same time. */
const CONCURRENT_UPLOADS = 8;

export interface StoreInput {
  storage: Storage;
  folder: string;
  files: ExtractedState['files'];
  gameKey: string;
  buildId: string;
  crossOriginIsolated: boolean;
  /** Called after each batch with how many files are done; throws to stop (cancel, shutdown). */
  afterBatch: (done: number) => Promise<void>;
}

export interface StoreResult {
  files: StoredFile[];
  /** How many files were sent; the rest were already stored. */
  uploaded: number;
}

export async function storeBuild(input: StoreInput): Promise<StoreResult> {
  const stored: StoredFile[] = [];
  let uploaded = 0;
  for (let start = 0; start < input.files.length; start += STORE_BATCH_SIZE) {
    const batch = input.files.slice(start, start + STORE_BATCH_SIZE);
    for (let offset = 0; offset < batch.length; offset += CONCURRENT_UPLOADS) {
      const results = await Promise.all(
        batch
          .slice(offset, offset + CONCURRENT_UPLOADS)
          .map(async (file) => storeFile(input, file)),
      );
      for (const result of results) {
        stored.push(result.file);
        uploaded += result.wasUploaded ? 1 : 0;
      }
    }
    await input.afterBatch(Math.min(start + STORE_BATCH_SIZE, input.files.length));
  }
  return { files: stored, uploaded };
}

async function storeFile(
  input: StoreInput,
  file: ExtractedState['files'][number],
): Promise<{ file: StoredFile; wasUploaded: boolean }> {
  const local = resolveInside(input.folder, file.path);
  const sha256 = await sha256Of(local);
  const headers = gameFileHeaders(file.path, {
    crossOriginIsolated: input.crossOriginIsolated,
    ...(needsFirstBytes(file.path) ? { firstBytes: await firstBytesOf(local) } : {}),
  });
  const key = storageKeys.buildFile(input.gameKey, input.buildId, file.path);
  const existing = await input.storage.headObject('games', key);
  const isStored =
    existing !== null &&
    existing.size === file.sizeBytes &&
    existing.metadata['checksum-sha256'] === sha256 &&
    sameHeaders(existing, headers);
  if (!isStored) {
    await input.storage.putObject('games', key, createReadStream(local), {
      ...headers,
      metadata: { ...headers.metadata, 'checksum-sha256': sha256 },
    });
  }
  return {
    file: {
      path: file.path,
      sizeBytes: file.sizeBytes,
      sha256,
      contentType: headers.contentType,
      contentEncoding: headers.contentEncoding ?? null,
    },
    wasUploaded: !isStored,
  };
}

function sameHeaders(
  existing: {
    contentType: string | undefined;
    contentEncoding: string | undefined;
    cacheControl: string | undefined;
    metadata: Record<string, string>;
  },
  headers: GameFileHeaders,
): boolean {
  return (
    existing.contentType === headers.contentType &&
    existing.contentEncoding === headers.contentEncoding &&
    existing.cacheControl === headers.cacheControl &&
    existing.metadata.isolation === headers.metadata.isolation
  );
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    if (Buffer.isBuffer(chunk)) {
      hash.update(chunk);
    }
  }
  return hash.digest('hex');
}

async function firstBytesOf(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(FIRST_BYTES_LENGTH);
    const { bytesRead } = await handle.read(buffer, 0, FIRST_BYTES_LENGTH, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
