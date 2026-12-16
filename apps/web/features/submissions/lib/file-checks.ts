import type {
  SubmissionFileRole,
  SubmissionImageMimeType,
  SubmissionsConfig,
} from '@zappyo/validation';

/*
 * The quick checks a chosen file gets before anything is sent (kyp/frontend/security.md section 11): its
 * type and size against the `submissions` settings the API gives. They are only for a fast, friendly
 * message; the API checks every file again.
 */

/** The limits the upload areas follow (`GET /v1/submissions/config`). */
export type FileLimits = Pick<
  SubmissionsConfig,
  'maxZipBytes' | 'maxImageBytes' | 'maxScreenshots' | 'imageMimeTypes'
>;

/** What the checks read of a file: a `File` has all three. */
export type ChosenFile = { name: string; size: number; type: string };

const KIB = 1024;
const MIB = 1024 * KIB;
const GIB = 1024 * MIB;

/** The names of the image types, for the messages. */
const IMAGE_TYPE_NAMES: Readonly<Record<SubmissionImageMimeType, string>> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
};

/** At most one decimal, without a trailing `.0`. */
function oneDecimal(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** A size as people read it: "820 KB", "4.5 MB", "1.2 GB" (in units of 1,024, as the API counts). */
export function formatFileSize(bytes: number): string {
  if (bytes >= GIB) {
    return `${oneDecimal(bytes / GIB)} GB`;
  }
  if (bytes >= MIB) {
    return `${oneDecimal(bytes / MIB)} MB`;
  }
  if (bytes >= KIB) {
    return `${String(Math.round(bytes / KIB))} KB`;
  }
  return `${String(bytes)} ${bytes === 1 ? 'byte' : 'bytes'}`;
}

/** "PNG, JPEG or WebP". */
export function imageTypesText(mimeTypes: readonly SubmissionImageMimeType[]): string {
  const names = mimeTypes.map((mimeType) => IMAGE_TYPE_NAMES[mimeType]);
  if (names.length <= 1) {
    return names.join('');
  }
  return `${names.slice(0, -1).join(', ')} or ${names.at(-1) ?? ''}`;
}

/** The `accept` attribute of a role's file input. */
export function acceptFor(role: SubmissionFileRole, limits: FileLimits): string {
  return role === 'GAME_ZIP' ? '.zip,application/zip' : limits.imageMimeTypes.join(',');
}

/** The rules shown beside a role's upload area, before a file is chosen. */
export function rulesText(role: SubmissionFileRole, limits: FileLimits): string {
  const images = imageTypesText(limits.imageMimeTypes);
  const imageSize = formatFileSize(limits.maxImageBytes);
  switch (role) {
    case 'GAME_ZIP':
      return `A .zip file of the game’s web build, up to ${formatFileSize(limits.maxZipBytes)}.`;
    case 'ICON':
      return `A square ${images} image, up to ${imageSize}. 512 × 512 pixels or larger looks best.`;
    case 'SCREENSHOT':
      return `Up to ${String(limits.maxScreenshots)} ${images} images, each up to ${imageSize}.`;
  }
}

function isImageType(
  type: string,
  mimeTypes: readonly SubmissionImageMimeType[],
): type is SubmissionImageMimeType {
  return mimeTypes.some((mimeType) => mimeType === type);
}

/** Why `file` cannot be uploaded as `role`, or `null` when it may be sent. */
export function fileRefusal(
  file: ChosenFile,
  role: SubmissionFileRole,
  limits: FileLimits,
): string | null {
  if (file.size === 0) {
    return `“${file.name}” is empty. Choose another file.`;
  }
  if (role === 'GAME_ZIP') {
    if (!/\.zip$/i.test(file.name)) {
      return `“${file.name}” is not a .zip file. Put the game’s web build in a .zip file.`;
    }
    if (file.size > limits.maxZipBytes) {
      return `“${file.name}” is ${formatFileSize(file.size)}. The largest game ZIP we accept is ${formatFileSize(limits.maxZipBytes)}.`;
    }
    return null;
  }
  if (!isImageType(file.type, limits.imageMimeTypes)) {
    return `“${file.name}” is not a ${imageTypesText(limits.imageMimeTypes)} image.`;
  }
  if (file.size > limits.maxImageBytes) {
    return `“${file.name}” is ${formatFileSize(file.size)}. Images can be up to ${formatFileSize(limits.maxImageBytes)}.`;
  }
  return null;
}

/** Why `adding` more screenshots would pass the limit, or `null`. `kept` are the ones already there. */
export function screenshotCountRefusal(
  kept: number,
  adding: number,
  limits: FileLimits,
): string | null {
  if (kept + adding <= limits.maxScreenshots) {
    return null;
  }
  const room = Math.max(0, limits.maxScreenshots - kept);
  return room === 0
    ? `You already have ${String(limits.maxScreenshots)} screenshots, the most we accept. Remove one to add another.`
    : `You can add ${String(room)} more ${room === 1 ? 'screenshot' : 'screenshots'} (at most ${String(limits.maxScreenshots)}).`;
}
