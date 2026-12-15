/*
 * The ad placements of the prototype, as a static seed until the API serves placements in Phase 5
 * (kyp/frontend/ads-and-consent.md section 2). Each reserves one size on phones (below the `tablet`
 * breakpoint, 640px) and one on larger screens, so the page keeps its layout when an ad fills the slot.
 */

export type AdSize = { width: number; height: number };

export type AdPlacement = {
  name: string;
  desktop: AdSize;
  phone: AdSize;
  /**
   * The box's reserved size as classes, phone first (Tailwind finds only whole class names in the code).
   * The box is never wider than its column, so a leaderboard narrows with the page; its height stays.
   */
  boxClassName: string;
  /** Leaderboards sit in the middle of their row; the sidebar slot fills its column. */
  isCentred: boolean;
};

export const AD_PLACEMENTS = {
  home_leaderboard: {
    name: 'home_leaderboard',
    desktop: { width: 728, height: 90 },
    phone: { width: 320, height: 100 },
    boxClassName: 'h-25 max-w-80 tablet:h-22.5 tablet:max-w-182',
    isCentred: true,
  },
  category_infeed: {
    name: 'category_infeed',
    desktop: { width: 970, height: 90 },
    phone: { width: 300, height: 250 },
    boxClassName: 'h-62.5 max-w-75 tablet:h-22.5 tablet:max-w-242.5',
    isCentred: true,
  },
  game_below_player: {
    name: 'game_below_player',
    desktop: { width: 728, height: 90 },
    phone: { width: 320, height: 100 },
    boxClassName: 'h-25 max-w-80 tablet:h-22.5 tablet:max-w-182',
    isCentred: true,
  },
  game_sidebar: {
    name: 'game_sidebar',
    desktop: { width: 300, height: 250 },
    phone: { width: 300, height: 250 },
    // The prototype's sidebar box: the column's width at 300:250, never taller than 260px.
    boxClassName: 'aspect-[6/5] max-h-65',
    isCentred: false,
  },
} as const satisfies Record<string, AdPlacement>;

export type AdPlacementName = keyof typeof AD_PLACEMENTS;

function isPlacementName(name: string): name is AdPlacementName {
  return Object.hasOwn(AD_PLACEMENTS, name);
}

/** The placement of that name, or `null` for a name the website does not know (from the homepage layout). */
export function placementOf(name: string): AdPlacement | null {
  return isPlacementName(name) ? AD_PLACEMENTS[name] : null;
}

/** "728×90", as the placeholder shows a size. */
export function sizeLabel(size: AdSize): string {
  return `${String(size.width)}×${String(size.height)}`;
}
