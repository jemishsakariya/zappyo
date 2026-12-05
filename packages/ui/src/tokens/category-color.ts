/**
 * The two colours of a category, derived from its hue (ui-ux-design-system.md 3.4). The hue is stored on
 * the category and edited by admins; it is never hardcoded.
 */

export interface CategoryColors {
  /** Sidebar square, chip dot, the tilted shape on category cards and banners. */
  swatch: string;
  /** Category card and list banner background, category pill. */
  tint: string;
}

/** A whole number from 0 to 359; other numbers wrap around, and a non-number becomes 0. */
export function normalizeHue(hue: number): number {
  if (!Number.isFinite(hue)) {
    return 0;
  }
  return ((Math.round(hue) % 360) + 360) % 360;
}

export function categoryColors(hue: number): CategoryColors {
  const safeHue = normalizeHue(hue);
  return {
    swatch: `oklch(0.74 0.15 ${String(safeHue)})`,
    tint: `oklch(0.74 0.15 ${String(safeHue)} / 0.2)`,
  };
}

/** Fixed hues of the list pages that are not categories. */
export const LIST_PAGE_HUES = {
  newGames: 135,
  popular: 30,
  favorites: 350,
  recentlyPlayed: 255,
  search: 275,
} as const;
