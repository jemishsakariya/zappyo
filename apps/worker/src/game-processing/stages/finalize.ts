/**
 * The manifest written at `FINALIZE` (kyp/backend/storage.md section 2): every stored file with its size,
 * checksum and headers, at `manifests/{buildId}.json` in the games bucket. Never served; used to check a
 * copy of the bucket and to delete a build's files.
 */
import { StorageError, storageKeys, type Storage } from '@zappyo/storage';
import { z } from 'zod';

import { StoredFileSchema, type StoredFile } from '../work-folder.js';

const BuildManifestSchema = z.object({
  buildId: z.string(),
  gameId: z.string(),
  gameKey: z.string(),
  entryPoint: z.string(),
  createdAt: z.string(),
  fileCount: z.number().int().min(0),
  totalSizeBytes: z.number().int().min(0),
  files: z.array(StoredFileSchema),
});
export type BuildManifest = z.infer<typeof BuildManifestSchema>;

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

/** The manifest of a build, or `null` when it is missing. Throws if it cannot be read or understood. */
export async function readManifest(
  storage: Storage,
  buildId: string,
): Promise<BuildManifest | null> {
  const chunks: Buffer[] = [];
  try {
    const stream = await storage.getObjectStream('games', storageKeys.buildManifest(buildId));
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
  } catch (error) {
    if (error instanceof StorageError && error.code === 'NOT_FOUND') {
      return null;
    }
    throw error;
  }
  return BuildManifestSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}
