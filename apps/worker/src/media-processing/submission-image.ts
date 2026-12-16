/**
 * Checks a developer's icon or screenshot (P6-BE-06, decision 0028 section 5): the real format is read from
 * the file, never trusted from the upload, and the whole image is decoded. Only PNG, JPEG and WebP are
 * accepted (`SUBMISSION_IMAGE_MIME_TYPES`). A file that does not decode is unsafe.
 *
 * The result is a WebP copy for the review screen, at most `PREVIEW_MAX_WIDTH` wide, upright and without
 * metadata. Animated images keep their first frame only. Pure work on buffers, tested without storage.
 */
import { SUBMISSION_IMAGE_MIME_TYPES, type SubmissionImageMimeType } from '@zappyo/validation';
import sharp, { type Metadata } from 'sharp';

/** A decompression bomb guard: 40 megapixels is far above any icon or screenshot. */
const MAX_INPUT_PIXELS = 40_000_000;
/** The review screen never shows an image wider than this. */
export const PREVIEW_MAX_WIDTH = 1600;
const MIME_TYPE_OF_FORMAT: Readonly<Record<string, SubmissionImageMimeType>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export class SubmissionImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmissionImageError';
  }
}

export interface CheckedImage {
  /** The real type, read from the file. */
  mimeType: SubmissionImageMimeType;
  /** Width and height after turning the image upright. */
  width: number;
  height: number;
  /** The WebP copy for the review screen. */
  preview: Buffer;
}

export async function checkSubmissionImage(input: Buffer): Promise<CheckedImage> {
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    throw new SubmissionImageError('The file is not an image that can be read.');
  }
  const mimeType = MIME_TYPE_OF_FORMAT[metadata.format];
  if (mimeType === undefined || !SUBMISSION_IMAGE_MIME_TYPES.includes(mimeType)) {
    throw new SubmissionImageError(
      `Images must be PNG, JPEG or WebP; this file is ${metadata.format}.`,
    );
  }
  const frameHeight = metadata.pageHeight ?? metadata.height;
  if (metadata.width * frameHeight > MAX_INPUT_PIXELS) {
    throw new SubmissionImageError(
      `Images may have at most ${String(MAX_INPUT_PIXELS / 1_000_000)} megapixels.`,
    );
  }
  const isTurned = (metadata.orientation ?? 1) >= 5;
  try {
    const preview = await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    })
      .rotate()
      .resize({ width: PREVIEW_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
    return {
      mimeType,
      width: isTurned ? frameHeight : metadata.width,
      height: isTurned ? metadata.width : frameHeight,
      preview,
    };
  } catch {
    throw new SubmissionImageError('The image is damaged and cannot be decoded.');
  }
}
