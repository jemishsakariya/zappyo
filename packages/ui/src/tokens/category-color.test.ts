import { describe, expect, it } from 'vitest';

import { categoryColors, normalizeHue } from './category-color.js';

describe('categoryColors', () => {
  it('returns the documented swatch and tint for a hue', () => {
    expect(categoryColors(200)).toEqual({
      swatch: 'oklch(0.74 0.15 200)',
      tint: 'oklch(0.74 0.15 200 / 0.2)',
    });
  });

  it.each([
    [360, 0],
    [-30, 330],
    [25.4, 25],
    [Number.NaN, 0],
  ])('normalizes hue %s to %s', (hue, expected) => {
    expect(normalizeHue(hue)).toBe(expected);
    expect(categoryColors(hue).swatch).toBe(`oklch(0.74 0.15 ${String(expected)})`);
  });
});
