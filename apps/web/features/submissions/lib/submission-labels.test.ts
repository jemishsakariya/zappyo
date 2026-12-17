import { describe, expect, it } from 'vitest';

import { GAME_TYPE_NAMES, technologyText } from './submission-labels';

describe('technologyText (P8-FE-06)', () => {
  it('says which technologies are not yet verified with a real build', () => {
    expect(technologyText('CONSTRUCT')).toBe('Construct (not yet verified with a real build)');
    expect(technologyText('UNITY_WEBGL')).toBe(
      'Unity (WebGL build) (Brotli, Gzip or uncompressed; the decompression fallback is not yet verified)',
    );
  });

  it('gives the verified technologies their plain names', () => {
    for (const type of ['HTML5', 'PHASER', 'GODOT', 'PLAYCANVAS', 'THREEJS'] as const) {
      expect(technologyText(type)).toBe(GAME_TYPE_NAMES[type]);
    }
  });
});
