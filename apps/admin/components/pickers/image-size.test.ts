import { describe, expect, it } from 'vitest';

import { pixelsText, smallImageWarning } from './image-size';

const SQUARE = { width: 512, height: 512 };
const WIDE = { width: 1280, height: 720 };

describe('smallImageWarning', () => {
  it('says nothing for a big enough image, no image, or one whose size is not known yet', () => {
    expect(smallImageWarning({ width: 512, height: 512 }, SQUARE)).toBeUndefined();
    expect(smallImageWarning({ width: 2048, height: 1024 }, SQUARE)).toBeUndefined();
    expect(smallImageWarning(null, SQUARE)).toBeUndefined();
    expect(smallImageWarning({ width: null, height: 100 }, SQUARE)).toBeUndefined();
    expect(smallImageWarning({ width: 100, height: null }, SQUARE)).toBeUndefined();
  });

  it('warns when either side is too small, naming the image’s size', () => {
    expect(smallImageWarning({ width: 511, height: 512 }, SQUARE)).toBe(
      'This image is 511 × 512 pixels, smaller than advised: it may look blurred.',
    );
    expect(smallImageWarning({ width: 512, height: 511 }, SQUARE)).toBe(
      'This image is 512 × 511 pixels, smaller than advised: it may look blurred.',
    );
  });

  it('holds a portrait image to the same sides turned, when either way fits', () => {
    expect(smallImageWarning({ width: 720, height: 1280 }, WIDE)).toMatch(/smaller than advised/);
    expect(
      smallImageWarning({ width: 720, height: 1280 }, { ...WIDE, eitherWay: true }),
    ).toBeUndefined();
    expect(
      smallImageWarning({ width: 1280, height: 720 }, { ...WIDE, eitherWay: true }),
    ).toBeUndefined();
    expect(smallImageWarning({ width: 719, height: 1280 }, { ...WIDE, eitherWay: true })).toMatch(
      /smaller than advised/,
    );
    expect(smallImageWarning({ width: 720, height: 1279 }, { ...WIDE, eitherWay: true })).toMatch(
      /smaller than advised/,
    );
  });
});

describe('pixelsText', () => {
  it('writes a size with thousands separated', () => {
    expect(pixelsText(1920, 640)).toBe('1,920 × 640 pixels');
  });
});
