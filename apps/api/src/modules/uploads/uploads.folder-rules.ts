/**
 * The checks on a folder upload's manifest (kyp/backend/game-pipeline.md section 4): the same path rules as
 * ZIP entries (section 6) and the same count and size limits, all **before** anything is signed. Pure, so
 * it is tested without storage.
 */
import {
  buildPathKey,
  MULTIPART_MAX_PART_SIZE_BYTES,
  normaliseBuildPath,
  parentFoldersOf,
  type FolderManifestEntry,
  type UploadsSettings,
} from '@zappyo/validation';

/**
 * A folder file goes to storage in one `PUT`, which must stay under Cloudflare's request size limit like
 * a multipart part. Bigger files are uploaded in a ZIP.
 */
export const FOLDER_MAX_FILE_BYTES = MULTIPART_MAX_PART_SIZE_BYTES;

export type FolderLimits = Pick<
  UploadsSettings,
  'maxFileCount' | 'maxSingleFileBytes' | 'maxExtractedBytes'
>;

export type ManifestCheck =
  | { ok: true; totalBytes: number }
  /** `INVALID`: a path breaks the rules (400). `TOO_LARGE`: a count or size limit (413). */
  | {
      ok: false;
      problem: 'INVALID' | 'TOO_LARGE';
      message: string;
      details: Record<string, unknown>;
    };

/** Checks a whole manifest; the first problem found is the answer. */
export function checkFolderManifest(
  manifest: readonly FolderManifestEntry[],
  limits: FolderLimits,
): ManifestCheck {
  if (manifest.length > limits.maxFileCount) {
    return tooLarge(
      `The folder has ${String(manifest.length)} files; the limit is ${String(limits.maxFileCount)}.`,
      { maxFileCount: limits.maxFileCount },
    );
  }
  const fileKeys = new Map<string, string>();
  const folderKeys = new Map<string, string>();
  let totalBytes = 0;
  for (const { relativePath, sizeBytes } of manifest) {
    const path = normaliseBuildPath(relativePath);
    if (!path.ok) {
      return invalid(`The path ${quoted(relativePath)} ${path.problem}.`, relativePath);
    }
    if (path.isDirectory || path.path !== relativePath) {
      return invalid(
        `The path ${quoted(relativePath)} is not a plain file path; send it as ${quoted(path.path)}.`,
        relativePath,
      );
    }
    const key = buildPathKey(relativePath);
    const twin = fileKeys.get(key) ?? folderKeys.get(key);
    if (twin !== undefined) {
      return invalid(
        `The paths ${quoted(twin)} and ${quoted(relativePath)} are the same file or folder once letter case is ignored.`,
        relativePath,
      );
    }
    fileKeys.set(key, relativePath);
    for (const folder of parentFoldersOf(relativePath)) {
      const folderKey = buildPathKey(folder);
      const file = fileKeys.get(folderKey);
      if (file !== undefined) {
        return invalid(`The path ${quoted(file)} is both a file and a folder.`, file);
      }
      folderKeys.set(folderKey, folder);
    }
    const sizeProblem = sizeProblemOf(relativePath, sizeBytes, limits);
    if (sizeProblem !== undefined) {
      return sizeProblem;
    }
    totalBytes += sizeBytes;
  }
  if (totalBytes > limits.maxExtractedBytes) {
    return tooLarge('The folder is larger than the upload limit.', {
      maxBytes: limits.maxExtractedBytes,
    });
  }
  return { ok: true, totalBytes };
}

function sizeProblemOf(
  relativePath: string,
  sizeBytes: number,
  limits: FolderLimits,
): ManifestCheck | undefined {
  if (sizeBytes > limits.maxSingleFileBytes) {
    return tooLarge(`The file ${quoted(relativePath)} is larger than the limit for one file.`, {
      relativePath,
      maxBytes: limits.maxSingleFileBytes,
    });
  }
  if (sizeBytes > FOLDER_MAX_FILE_BYTES) {
    return tooLarge(
      `The file ${quoted(relativePath)} is larger than 64 MB, the most one file of a folder upload can be. Upload the build as a ZIP file instead.`,
      { relativePath, maxBytes: FOLDER_MAX_FILE_BYTES },
    );
  }
  return undefined;
}

function invalid(message: string, relativePath: string): ManifestCheck {
  return { ok: false, problem: 'INVALID', message, details: { relativePath } };
}

function tooLarge(message: string, details: Record<string, unknown>): ManifestCheck {
  return { ok: false, problem: 'TOO_LARGE', message, details };
}

function quoted(path: string): string {
  return JSON.stringify(path.length > 200 ? `${path.slice(0, 200)}…` : path);
}
