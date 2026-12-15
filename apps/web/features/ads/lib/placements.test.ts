import { describe, expect, it } from 'vitest';

import { AD_PLACEMENTS, placementOf, sizeLabel } from './placements';

describe('ad placements', () => {
  it('keeps the four prototype placements with their sizes per device (ads-and-consent.md section 2)', () => {
    const sizes = Object.values(AD_PLACEMENTS).map((placement) => [
      placement.name,
      sizeLabel(placement.desktop),
      sizeLabel(placement.phone),
    ]);
    expect(sizes).toEqual([
      ['home_leaderboard', '728×90', '320×100'],
      ['category_infeed', '970×90', '300×250'],
      ['game_below_player', '728×90', '320×100'],
      ['game_sidebar', '300×250', '300×250'],
    ]);
  });

  it('reserves each size with classes for phones and for larger screens', () => {
    // 4px a step: 90px is 22.5, 100px is 25, 250px is 62.5; widths are the box's largest.
    expect(AD_PLACEMENTS.home_leaderboard.boxClassName).toBe(
      'h-25 max-w-80 tablet:h-22.5 tablet:max-w-182',
    );
    expect(AD_PLACEMENTS.category_infeed.boxClassName).toBe(
      'h-62.5 max-w-75 tablet:h-22.5 tablet:max-w-242.5',
    );
  });

  it('knows a placement by name and nothing else', () => {
    expect(placementOf('game_sidebar')?.name).toBe('game_sidebar');
    expect(placementOf('toString')).toBeNull();
    expect(placementOf('home_skyscraper')).toBeNull();
  });
});
