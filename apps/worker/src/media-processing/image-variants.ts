/**
 * Turns an uploaded image into the variants the website serves (kyp/backend/storage.md section 3):
 * WebP and AVIF at fixed widths, never wider than the original, with every bit of metadata (EXIF, GPS,
 * colour profiles beyond sRGB) removed. Pure work on buffers, so it is tested without storage.
 *
 * The real format is read from the file, never trusted from the upload: only PNG, JPEG, WebP, AVIF and
 * GIF are accepted. SVG and everything else are refused, even though sharp could read some of them.
 */
import { MEDIA_VARIANT_WIDTHS } from '@zappyo/validation';
import sharp, { type Metadata, type Sharp } from 'sharp';

/** The formats an upload may really be, as sharp names them (`heif` with AV1 inside is AVIF). */
const ACCEPTED_FORMATS = new Set(['png', 'jpeg', 'webp', 'heif', 'gif']);
/** A decompression bomb guard: 40 megapixels is far above any image we show. */
const MAX_INPUT_PIXELS = 40_000_000;
/** Below this the variant names (`w16`…) and any use on the site make no sense. */
const MIN_WIDTH = 16;

export class ImageRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageRejectedError';
  }
}

export interface ImageVariant {
  format: 'webp' | 'avif';
  /** The variant's name in its key: `w320`, `w640`, `w1280`, or the original width when smaller. */
  name: string;
  width: number;
  height: number;
  contentType: string;
  body: Buffer;
}

export interface ProcessedImage {
  /** Width and height after turning the image upright (EXIF orientation). */
  width: number;
  height: number;
  isAnimated: boolean;
  variants: ImageVariant[];
}

function readerOf(input: Buffer, isAnimated: boolean): Sharp {
  return sharp(input, {
    animated: isAnimated,
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: 'error',
  });
}

/** The widths to make: every fixed width up to the original's, or the original width when it is smaller. */
export function variantWidthsFor(originalWidth: number): number[] {
  const widths = MEDIA_VARIANT_WIDTHS.filter((width) => width <= originalWidth);
  return widths.length > 0 ? widths : [originalWidth];
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let metadata: Metadata;
  try {
    // Reads the header only; no pixels are decoded yet.
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    throw new ImageRejectedError('The file is not an image we can read.');
  }
  const { format, compression } = metadata;
  if (!ACCEPTED_FORMATS.has(format) || (format === 'heif' && compression !== 'av1')) {
    throw new ImageRejectedError(`Images must be PNG, JPEG, WebP, AVIF or GIF, not ${format}.`);
  }
  const isAnimated = (metadata.pages ?? 1) > 1;
  // Orientation 5 to 8 means the stored image is turned on its side.
  const isTurned = (metadata.orientation ?? 1) >= 5;
  const frameHeight = metadata.pageHeight ?? metadata.height;
  const width = isTurned ? frameHeight : metadata.width;
  const height = isTurned ? metadata.width : frameHeight;
  if (width < MIN_WIDTH || height < 1) {
    throw new ImageRejectedError(`Images must be at least ${MIN_WIDTH} pixels wide.`);
  }
  // A decompression bomb is refused before decoding; `limitInputPixels` guards the decoder as well.
  if (metadata.width * (metadata.pageHeight ?? metadata.height) > MAX_INPUT_PIXELS) {
    throw new ImageRejectedError(
      `Images may have at most ${MAX_INPUT_PIXELS / 1_000_000} megapixels.`,
    );
  }

  const variants: ImageVariant[] = [];
  // An animated image keeps its animation in WebP; AVIF output would keep only the first frame.
  const formats: Array<'webp' | 'avif'> = isAnimated ? ['webp'] : ['webp', 'avif'];
  try {
    for (const targetWidth of variantWidthsFor(width)) {
      for (const variantFormat of formats) {
        const resized = readerOf(input, isAnimated)
          .rotate()
          .resize({ width: targetWidth, withoutEnlargement: true });
        const encoded =
          variantFormat === 'webp'
            ? resized.webp({ quality: 82, effort: 4 })
            : resized.avif({ quality: 55, effort: 4 });
        const { data, info } = await encoded.toBuffer({ resolveWithObject: true });
        variants.push({
          format: variantFormat,
          name: `w${String(targetWidth)}`,
          width: info.width,
          height: isAnimated ? (info.pageHeight ?? info.height) : info.height,
          contentType: `image/${variantFormat}`,
          body: data,
        });
      }
    }
  } catch (error) {
    if (error instanceof ImageRejectedError) {
      throw error;
    }
    throw new ImageRejectedError('The image is damaged and cannot be converted.');
  }
  return { width, height, isAnimated, variants };
}
