import { describe, expect, it } from 'vitest';

import { mediaImageLoader, mediaVariantUrl } from './media-image-loader';

const WIDEST = 'https://assets.example.test/media/2026/12/abc/w1280.webp';

describe('mediaVariantUrl', () => {
  it.each([
    [96, 'w320'],
    [320, 'w320'],
    [321, 'w640'],
    [640, 'w640'],
    [828, 'w1280'],
    [3840, 'w1280'],
  ])('draws %i pixels with the %s variant', (width, variant) => {
    expect(mediaVariantUrl(WIDEST, width)).toBe(
      `https://assets.example.test/media/2026/12/abc/${variant}.webp`,
    );
  });

  it('never asks for a variant wider than the one the API gave', () => {
    const upTo640 = 'https://assets.example.test/media/2026/12/abc/w640.avif';
    expect(mediaVariantUrl(upTo640, 1200)).toBe(upTo640);
    expect(mediaVariantUrl(upTo640, 200)).toBe(
      'https://assets.example.test/media/2026/12/abc/w320.avif',
    );
  });

  it('keeps the only variant of a small image, and any other URL', () => {
    const small = 'https://assets.example.test/media/2026/12/abc/w200.webp';
    expect(mediaVariantUrl(small, 96)).toBe(small);
    expect(mediaVariantUrl('/brand/zappyo-icon.webp', 96)).toBe('/brand/zappyo-icon.webp');
  });

  it('is the loader next/image calls', () => {
    expect(mediaImageLoader({ src: WIDEST, width: 200 })).toContain('/w320.webp');
  });
});
