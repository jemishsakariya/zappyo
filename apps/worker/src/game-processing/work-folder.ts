/**
 * The private work folder of one build while it is processed (kyp/backend/decisions/BE-0004): the
 * downloaded upload, the extracted files, and two small records that let a retried job continue where
 * the last attempt stopped.
 *
 * ```text
 * {tempDir}/builds/{buildId}/
 *   upload.zip        DOWNLOAD (ZIP uploads)
 *   files/            EXTRACT, or DOWNLOAD for folder uploads
 *   extracted.json    the file list, written when files/ is complete
 *   stored.json       what STORE put in the games bucket, written when STORE is complete
 * ```
 *
 * The folder name is the build id, so a retry on the same worker finds it. A retry on another worker
 * does not, and goes back to `DOWNLOAD` (`resumeStageOf`).
 */
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { BuildProcessingStage, UploadKind } from '@zappyo/validation';
import { z } from 'zod';

export interface WorkFolder {
  root: string;
  archive: string;
  files: string;
  extracted: string;
  stored: string;
}

export function workFolderOf(tempDir: string, buildId: string): WorkFolder {
  const root = join(tempDir, 'builds', buildId);
  return {
    root,
    archive: join(root, 'upload.zip'),
    files: join(root, 'files'),
    extracted: join(root, 'extracted.json'),
    stored: join(root, 'stored.json'),
  };
}

const ExtractedFileSchema = z.object({ path: z.string(), sizeBytes: z.number().int().min(0) });

/** The build's files after `EXTRACT` (or a folder `DOWNLOAD`). */
export const ExtractedStateSchema = z.object({
  files: z.array(ExtractedFileSchema),
  /** OS leftovers left out (`__MACOSX/…`, `.DS_Store`). */
  skipped: z.array(z.string()),
  /** The single wrapping folder that was removed, if there was one. */
  strippedRoot: z.string().nullable(),
});
export type ExtractedState = z.infer<typeof ExtractedStateSchema>;

/** One file as `STORE` put it in the games bucket; the manifest lists these. */
export const StoredFileSchema = z.object({
  path: z.string(),
  sizeBytes: z.number().int().min(0),
  sha256: z.string(),
  contentType: z.string(),
  contentEncoding: z.string().nullable(),
});
export const StoredStateSchema = z.object({ files: z.array(StoredFileSchema) });
export type StoredFile = z.infer<typeof StoredFileSchema>;
export type StoredState = z.infer<typeof StoredStateSchema>;

/** Writes a record whole or not at all: a crash never leaves half a file that looks finished. */
export async function writeRecord(path: string, value: unknown): Promise<void> {
  const partial = `${path}.partial`;
  await writeFile(partial, JSON.stringify(value));
  await rename(partial, path);
}

/** A record, or `null` when it is missing or unreadable (the stage that writes it runs again). */
export async function readRecord<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
): Promise<z.infer<Schema> | null> {
  try {
    const parsed = schema.safeParse(JSON.parse(await readFile(path, 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Empties a folder, making it if needed. */
export async function emptyFolder(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true });
  await mkdir(path, { recursive: true });
}

export async function removeWorkFolder(work: WorkFolder): Promise<void> {
  await rm(work.root, { recursive: true, force: true });
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Which inputs of the later stages are still in the work folder. */
export interface WorkFolderContents {
  hasArchive: boolean;
  hasExtracted: boolean;
  hasStored: boolean;
}

export async function contentsOf(work: WorkFolder): Promise<WorkFolderContents> {
  return {
    hasArchive: await exists(work.archive),
    hasExtracted: (await readRecord(work.extracted, ExtractedStateSchema)) !== null,
    hasStored: (await readRecord(work.stored, StoredStateSchema)) !== null,
  };
}

/** Every stage, in order (BE-0004). */
export const STAGES = [
  'DOWNLOAD',
  'ARCHIVE_CHECK',
  'MALWARE_SCAN',
  'EXTRACT',
  'FILE_CHECK',
  'DETECT',
  'CONFIGURE',
  'STORE',
  'FINALIZE',
] as const satisfies readonly BuildProcessingStage[];

/** Stages only a ZIP upload has: a folder upload arrives as files. */
const ARCHIVE_STAGES: readonly BuildProcessingStage[] = [
  'ARCHIVE_CHECK',
  'MALWARE_SCAN',
  'EXTRACT',
];

/** The stages a build of this upload kind goes through. */
export function stagesFor(kind: UploadKind): BuildProcessingStage[] {
  return STAGES.filter((stage) => kind !== 'FOLDER' || !ARCHIVE_STAGES.includes(stage));
}

/**
 * Where a (retried) job starts: the saved stage, run again because it may not have finished, unless an
 * input it needs is gone from the work folder. Then it goes back to the stage that makes the input.
 */
export function resumeStageOf(
  saved: BuildProcessingStage | null,
  kind: UploadKind,
  contents: WorkFolderContents,
): BuildProcessingStage {
  if (saved === null || saved === 'DOWNLOAD') {
    return 'DOWNLOAD';
  }
  if (ARCHIVE_STAGES.includes(saved)) {
    return kind === 'ZIP' && contents.hasArchive ? saved : 'DOWNLOAD';
  }
  if (!contents.hasExtracted) {
    return 'DOWNLOAD';
  }
  if (saved === 'FINALIZE' && !contents.hasStored) {
    return 'STORE';
  }
  return saved;
}
