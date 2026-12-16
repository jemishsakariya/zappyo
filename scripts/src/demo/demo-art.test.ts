import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { DEMO_ART_SIZES, demoArtSvg, drawDemoArt } from './demo-art.js';

describe('demo artwork', () => {
  it('draws a PNG at the size admins are asked for, for each role', async () => {
    for (const role of ['ICON', 'THUMBNAIL'] as const) {
      const metadata = await sharp(await drawDemoArt(role, 210, 4)).metadata();
      expect(metadata.format).toBe('png');
      expect({ width: metadata.width, height: metadata.height }).toEqual(DEMO_ART_SIZES[role]);
    }
  });

  it('draws the same picture for the same game and another for the next one', () => {
    expect(demoArtSvg('THUMBNAIL', 210, 4)).toBe(demoArtSvg('THUMBNAIL', 210, 4));
    expect(demoArtSvg('THUMBNAIL', 210, 5)).not.toBe(demoArtSvg('THUMBNAIL', 210, 4));
  });

  it('draws shapes only: no text, no links and no outside files', () => {
    const svg = demoArtSvg('ICON', 0, 1);
    expect(svg).not.toMatch(/<text|<image|href=|url\((?!#g\))/u);
  });
});
