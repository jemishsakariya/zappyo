import { MEDIA_VARIANT_WIDTHS } from '@zappyo/validation';
import type { ImageLoaderProps } from 'next/image';

/** The name of a media variant at the end of its URL: `…/w1280.webp` (kyp/backend/storage.md). */
const VARIANT_NAME = /\/w(\d+)\.(webp|avif)$/;

/**
 * The URL of the media variant to draw an image `width` pixels wide (decision FE-0023). The API gives the
 * widest variant; every standard width up to it exists too, so the smallest standard width that covers
 * `width` is picked, and never a wider one than the API gave. Any other URL is returned unchanged.
 */
export function mediaVariantUrl(src: string, width: number): string {
  const match = VARIANT_NAME.exec(src);
  if (match === null) {
    return src;
  }
  const widest = Number(match[1]);
  if (!MEDIA_VARIANT_WIDTHS.some((standard) => standard === widest)) {
    return src;
  }
  const chosen =
    MEDIA_VARIANT_WIDTHS.find((standard) => standard >= width && standard <= widest) ?? widest;
  return src.replace(VARIANT_NAME, `/w${String(chosen)}.${match[2] ?? 'webp'}`);
}

/** The `next/image` loader for game images: picks the variant instead of using the Next.js optimizer. */
export function mediaImageLoader({ src, width }: ImageLoaderProps): string {
  return mediaVariantUrl(src, width);
}
