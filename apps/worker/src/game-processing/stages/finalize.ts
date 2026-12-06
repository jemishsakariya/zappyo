/**
 * The manifest written at `FINALIZE` (kyp/backend/storage.md section 2): every stored file with its size,
 * checksum and headers, at `manifests/{buildId}.json` in the games bucket. Never served; used to check a
 * copy of the bucket and to delete a build's files.
 */
import { storageKeys, type Storage } from '@zappyo/storage';

import type { StoredFile } from '../work-folder.js';

export interface BuildManifest {
  buildId: string;
  gameId: string;
  gameKey: string;
  entryPoint: string;
  createdAt: string;
  fileCount: number;
  totalSizeBytes: number;
  files: StoredFile[];
}

export function manifestOf(
  build: { buildId: string; gameId: string; gameKey: string; entryPoint: string },
  files: readonly StoredFile[],
  now: Date,
): BuildManifest {
  return {
    ...build,
    createdAt: now.toISOString(),
    fileCount: files.length,
    totalSizeBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
    files: [...files],
  };
}

export async function writeManifest(storage: Storage, manifest: BuildManifest): Promise<void> {
  await storage.putObject(
    'games',
    storageKeys.buildManifest(manifest.buildId),
    JSON.stringify(manifest),
    { contentType: 'application/json', cacheControl: 'no-store' },
  );
}
