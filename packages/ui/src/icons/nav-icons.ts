import {
  Flame,
  Gamepad2,
  Heart,
  History,
  House,
  LayoutGrid,
  Newspaper,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

/**
 * The icons a navigation item may use (ui-ux-design-system.md 11). Admins pick from these names, so the
 * list is the contract between the navigation data and the code: add a name here before using it.
 */
export const NAV_ICONS = {
  home: House,
  'recently-played': History,
  'new-games': Sparkles,
  popular: TrendingUp,
  trending: Flame,
  favorites: Heart,
  games: Gamepad2,
  collections: LayoutGrid,
  blog: Newspaper,
} as const satisfies Record<string, LucideIcon>;

export type NavIconName = keyof typeof NAV_ICONS;

/** Whether a name from data is one of the allowed icons. */
export function isNavIconName(name: string): name is NavIconName {
  return Object.hasOwn(NAV_ICONS, name);
}
