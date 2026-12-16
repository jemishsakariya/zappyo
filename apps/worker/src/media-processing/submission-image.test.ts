import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  checkSubmissionImage,
  PREVIEW_MAX_WIDTH,
  SubmissionImageError,
} from './submission-image.js';

async function image(format: 'png' | 'jpeg' | 'webp' | 'gif', width: number, height: number) {
  const base = sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } },
  });
  return base.toFormat(format).toBuffer();
}

describe('checkSubmissionImage', () => {
  it.each(['png', 'jpeg', 'webp'] as const)(
    'accepts a real %s and reads its true type',
    async (format) => {
      const checked = await checkSubmissionImage(await image(format, 300, 200));
      expect(checked).toMatchObject({ mimeType: `image/${format}`, width: 300, height: 200 });
      const preview = await sharp(checked.preview).metadata();
      expect(preview.format).toBe('webp');
    },
  );

  it('shrinks a wide screenshot for the review screen', async () => {
    const checked = await checkSubmissionImage(await image('png', 2400, 1200));
    expect(checked.width).toBe(2400);
    expect((await sharp(checked.preview).metadata()).width).toBe(PREVIEW_MAX_WIDTH);
  });

  it('refuses a GIF, an SVG and a file that is not an image', async () => {
    await expect(checkSubmissionImage(await image('gif', 64, 64))).rejects.toThrow(
      SubmissionImageError,
    );
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(checkSubmissionImage(svg)).rejects.toThrow(SubmissionImageError);
    await expect(checkSubmissionImage(Buffer.from('MZ not an image'))).rejects.toThrow(
      SubmissionImageError,
    );
  });

  it('refuses a truncated image that only looks like one', async () => {
    const full = await image('png', 400, 400);
    await expect(checkSubmissionImage(full.subarray(0, 120))).rejects.toThrow(SubmissionImageError);
  });
});
