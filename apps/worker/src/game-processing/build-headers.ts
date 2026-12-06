/**
 * Rewrites the headers of a build's stored files to match the game's current isolation setting
 * (kyp/backend/game-pipeline.md section 14). Used by `apply-build-headers` and by `FINALIZE` when the
 * setting changed while the build was being processed.
 *
 * The type and the encoding of each file come from the manifest, where `STORE` saved them, so no file is
 * read again. A file whose headers already match is not touched: running this twice changes nothing.
 */
import { storageKeys, type ObjectInfo, type Storage } from '@zappyo/storage';

import { storedFileHeaders, type GameFileHeaders } from './content-headers/index.js';
import type { StoredFile } from './work-folder.js';

/** Files sent to storage at the same time. */
const CONCURRENT_COPIES = 8;

export interface ApplyHeadersInput {
  storage: Storage;
  gameKey: string;
  buildId: string;
  files: readonly StoredFile[];
  crossOriginIsolated: boolean;
}

/** Returns how many files were rewritten. Throws if a file is missing. */
export async function applyStoredHeaders(input: ApplyHeadersInput): Promise<number> {
  let rewritten = 0;
  for (let start = 0; start < input.files.length; start += CONCURRENT_COPIES) {
    const results = await Promise.all(
      input.files
        .slice(start, start + CONCURRENT_COPIES)
        .map(async (file) => applyOne(input, file)),
    );
    rewritten += results.filter(Boolean).length;
  }
  return rewritten;
}

async function applyOne(input: ApplyHeadersInput, file: StoredFile): Promise<boolean> {
  const key = storageKeys.buildFile(input.gameKey, input.buildId, file.path);
  const existing = await input.storage.headObject('games', key);
  if (existing === null) {
    throw new Error(`The stored file ${file.path} is missing.`);
  }
  const headers = storedFileHeaders(file, input.crossOriginIsolated);
  if (hasHeaders(existing, headers)) {
    return false;
  }
  const location = { bucket: 'games', key } as const;
  await input.storage.copyObject(location, location, {
    ...headers,
    metadata: { ...headers.metadata, 'checksum-sha256': file.sha256 },
  });
  return true;
}

/** Whether a stored file already has these headers. */
export function hasHeaders(
  existing: Pick<ObjectInfo, 'contentType' | 'contentEncoding' | 'cacheControl' | 'metadata'>,
  headers: GameFileHeaders,
): boolean {
  return (
    existing.contentType === headers.contentType &&
    existing.contentEncoding === headers.contentEncoding &&
    existing.cacheControl === headers.cacheControl &&
    existing.metadata.isolation === headers.metadata.isolation
  );
}
