import { crc32 } from 'node:zlib';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { ImageRejectedError, processImage, variantWidthsFor } from './image-variants.js';

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: '#3366cc' } });
}

/**
 * A pixel bomb without the cost of making one: a small PNG whose header claims `width` × `height`. The
 * IHDR chunk starts at byte 8; width and height follow its length and type, then its CRC.
 */
async function pngClaiming(width: number, height: number): Promise<Buffer> {
  const png = Buffer.from(await solid(16, 16).png().toBuffer());
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png.writeUInt32BE(crc32(png.subarray(12, 29)), 29);
  return png;
}

describe('variantWidthsFor', () => {
  it('makes the fixed widths up to the original, or the original width when it is smaller', () => {
    expect(variantWidthsFor(2000)).toEqual([320, 640, 1280]);
    expect(variantWidthsFor(700)).toEqual([320, 640]);
    expect(variantWidthsFor(100)).toEqual([100]);
  });
});

// AVIF encoding is slow on small CI machines.
describe('processImage', { timeout: 20_000 }, () => {
  it('makes WebP and AVIF at each width, never wider than the original', async () => {
    const result = await processImage(await solid(2000, 1000).png().toBuffer());
    expect(result).toMatchObject({ width: 2000, height: 1000, isAnimated: false });
    expect(result.variants.map((variant) => `${variant.name}.${variant.format}`)).toEqual([
      'w320.webp',
      'w320.avif',
      'w640.webp',
      'w640.avif',
      'w1280.webp',
      'w1280.avif',
    ]);
    const w640 = result.variants.find((variant) => variant.name === 'w640');
    expect(w640).toMatchObject({ width: 640, height: 320, contentType: 'image/webp' });
    for (const variant of result.variants) {
      expect((await sharp(variant.body).metadata()).format).toBe(
        variant.format === 'webp' ? 'webp' : 'heif',
      );
    }
  });

  it('turns a sideways photo upright and removes its EXIF data', async () => {
    const photo = await solid(400, 200)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .withExif({ IFD0: { Copyright: 'Secret place' } })
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();

    const result = await processImage(photo);
    expect([result.width, result.height]).toEqual([200, 400]);
    for (const variant of result.variants) {
      const metadata = await sharp(variant.body).metadata();
      expect(metadata.exif).toBeUndefined();
      expect([metadata.width, metadata.height]).toEqual([200, 400]);
    }
  });

  it('keeps a GIF animated, in WebP only', async () => {
    const frames = await Promise.all(
      ['#ff0000', '#00ff00'].map(async (colour) =>
        sharp({ create: { width: 64, height: 32, channels: 3, background: colour } })
          .png()
          .toBuffer(),
      ),
    );
    const gif = await sharp(frames, { join: { animated: true } })
      .gif()
      .toBuffer();
    const result = await processImage(gif);
    expect(result).toMatchObject({ width: 64, height: 32, isAnimated: true });
    expect(result.variants.map((variant) => variant.format)).toEqual(['webp']);
    expect((await sharp(result.variants[0]?.body, { animated: true }).metadata()).pages).toBe(2);
  });

  it('refuses SVG, text with an image name, a tiny image and a pixel bomb', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script></svg>',
    );
    const tiny = await solid(8, 8).png().toBuffer();
    const bomb = await pngClaiming(10_000, 10_000);
    expect(await sharp(bomb).metadata()).toMatchObject({ width: 10_000, height: 10_000 });
    for (const input of [svg, Buffer.from('<?php echo 1; ?>'), tiny, bomb]) {
      await expect(processImage(input)).rejects.toBeInstanceOf(ImageRejectedError);
    }
    await expect(processImage(bomb)).rejects.toThrow('at most 40 megapixels');
  });
});
