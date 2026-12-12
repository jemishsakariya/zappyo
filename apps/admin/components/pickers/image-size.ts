import type { MediaAssetSummary } from '@zappyo/validation';

/** The smallest size an image should have for where the website shows it, in pixels. */
export type MinImageSize = {
  width: number;
  height: number;
  /** Portrait or landscape both fit: the long side is held to `width`, the short side to `height`. */
  eitherWay?: boolean | undefined;
};

/** "1280 × 720 pixels". */
export function pixelsText(width: number, height: number): string {
  return `${width.toLocaleString('en')} × ${height.toLocaleString('en')} pixels`;
}

/**
 * A warning when the chosen image is smaller than advised, so it would look blurred on the website;
 * `undefined` when it is big enough or its size is not known yet. It never stops a save.
 */
export function smallImageWarning(
  asset: Pick<MediaAssetSummary, 'width' | 'height'> | null,
  min: MinImageSize,
): string | undefined {
  if (asset === null || asset.width === null || asset.height === null) {
    return undefined;
  }
  const [long, short] =
    min.eitherWay === true
      ? [Math.max(asset.width, asset.height), Math.min(asset.width, asset.height)]
      : [asset.width, asset.height];
  if (long >= min.width && short >= min.height) {
    return undefined;
  }
  return `This image is ${pixelsText(asset.width, asset.height)}, smaller than advised: it may look blurred.`;
}
