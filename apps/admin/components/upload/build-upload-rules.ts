import { MULTIPART_MAX_PART_SIZE_BYTES, type UploadLimits } from '@zappyo/validation';

import { formatFileSize } from '@/lib/format';
import type { FolderFile } from '@/services/folder-upload-client';

/*
 * What the build upload checks before anything is sent (kyp/backend/game-pipeline.md section 4): a ZIP's
 * name and size, and a folder's files, count and sizes, against the `uploads` limits. The API checks the
 * same again; these only spare the admin a wait and say what to do instead.
 */

/** The largest file a folder upload can hold: it goes in one `PUT`, like a part of a ZIP upload. */
export const FOLDER_MAX_FILE_BYTES = MULTIPART_MAX_PART_SIZE_BYTES;

/** Files an operating system leaves in a folder that are never part of a game. */
const LEFTOVER_FILE_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const LEFTOVER_FOLDER_NAMES = new Set(['__macosx']);

/** Whether a path is an operating system's leftover (`.DS_Store`, `Thumbs.db`, `__MACOSX/…`). */
export function isOsLeftover(relativePath: string): boolean {
  const parts = relativePath.split('/');
  const name = parts.at(-1)?.toLowerCase() ?? '';
  return (
    LEFTOVER_FILE_NAMES.has(name) ||
    name.startsWith('._') ||
    parts.some((part) => LEFTOVER_FOLDER_NAMES.has(part.toLowerCase()))
  );
}

/** A chosen file with the path inside the folder the browser gives it (`webkitRelativePath`). */
export type ChosenFolderFile = { file: File; relativePath: string };

/**
 * The folder the admin chose: its name (the first part of every path) and its files without the
 * operating system's leftovers. The paths keep the folder's name; the worker removes it (P2-BE-06).
 */
export function folderOf(chosen: readonly ChosenFolderFile[]): {
  folderName: string;
  files: FolderFile[];
} {
  const files = chosen
    .filter(({ relativePath }) => !isOsLeftover(relativePath))
    .map(({ relativePath, file }) => ({ relativePath, file }));
  const folderName = chosen[0]?.relativePath.split('/')[0] ?? '';
  return { folderName, files };
}

/**
 * Why a build cannot be sent. `overLimit` is true when it breaks one of the limits an admin can change on
 * Settings → Game uploads, so the message can link there (P8-AD-13).
 */
export type Refusal = { message: string; overLimit: boolean };

function refusal(message: string): Refusal {
  return { message, overLimit: false };
}

function overLimit(message: string): Refusal {
  return { message, overLimit: true };
}

/** Why `file` cannot be sent as a build, or `null` when it may be. */
export function zipRefusal(file: File, limits: UploadLimits): Refusal | null {
  if (!/\.zip$/i.test(file.name)) {
    return refusal(
      `“${file.name}” is not a ZIP file. Choose a .zip file, or choose the game's folder.`,
    );
  }
  if (file.size === 0) {
    return refusal(`“${file.name}” is empty.`);
  }
  if (file.size > limits.maxArchiveBytes) {
    return overLimit(
      `“${file.name}” is ${formatFileSize(file.size)}. The largest ZIP file allowed is ${formatFileSize(limits.maxArchiveBytes)}.`,
    );
  }
  return null;
}

/** Why the folder cannot be sent, or `null` when it may be. */
export function folderRefusal(files: readonly FolderFile[], limits: UploadLimits): Refusal | null {
  if (files.length === 0) {
    return refusal('The folder is empty.');
  }
  if (files.length > limits.maxFileCount) {
    return overLimit(
      `The folder has ${files.length.toLocaleString('en')} files. The most allowed is ${limits.maxFileCount.toLocaleString('en')}.`,
    );
  }
  // A fixed size, not a setting: one file of a folder goes in one piece.
  const tooBigForFolder = files.find(({ file }) => file.size > FOLDER_MAX_FILE_BYTES);
  if (tooBigForFolder !== undefined) {
    return refusal(
      `“${tooBigForFolder.relativePath}” is ${formatFileSize(tooBigForFolder.file.size)}. One file of a folder can be at most ${formatFileSize(FOLDER_MAX_FILE_BYTES)}: upload the game as a ZIP file instead.`,
    );
  }
  const tooBig = files.find(({ file }) => file.size > limits.maxSingleFileBytes);
  if (tooBig !== undefined) {
    return overLimit(
      `“${tooBig.relativePath}” is ${formatFileSize(tooBig.file.size)}. The largest file allowed is ${formatFileSize(limits.maxSingleFileBytes)}.`,
    );
  }
  const totalBytes = files.reduce((sum, { file }) => sum + file.size, 0);
  if (totalBytes > limits.maxExtractedBytes) {
    return overLimit(
      `The folder holds ${formatFileSize(totalBytes)}. The most a game can hold is ${formatFileSize(limits.maxExtractedBytes)}.`,
    );
  }
  return null;
}

/** The limits, shown before a file is chosen. */
export function rulesText(limits: UploadLimits): string {
  return `A .zip file up to ${formatFileSize(limits.maxArchiveBytes)}, or the game's folder: up to ${limits.maxFileCount.toLocaleString('en')} files and ${formatFileSize(limits.maxExtractedBytes)} in all, each file at most ${formatFileSize(Math.min(limits.maxSingleFileBytes, FOLDER_MAX_FILE_BYTES))}.`;
}
