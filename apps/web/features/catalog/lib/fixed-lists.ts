import type { PublicGameSort } from '@zappyo/validation';

import { routes, type GameSort } from '@/lib/routes';

/** The lists with a fixed order and banner (prototype-reference.md section 3). */
export type FixedListKey = 'all' | 'new' | 'popular' | 'trending';

export type FixedList = {
  title: string;
  description: string;
  /** The banner's fixed hue. */
  hue: number;
  /** The API's order; `null` for `/games`, whose sort switch picks it. */
  sort: PublicGameSort | null;
  /** The address of a page of the list (with the sort on `/games`). */
  href: (position: { page?: number; sort?: GameSort }) => string;
};

export const FIXED_LISTS: Readonly<Record<FixedListKey, FixedList>> = {
  all: {
    title: 'All Games',
    description: 'Every game on the site, ready to play in your browser.',
    hue: 200,
    sort: null,
    href: (position) => routes.games(position),
  },
  new: {
    title: 'New Games',
    description: 'The latest games added to the site, newest first.',
    hue: 135,
    sort: 'new',
    href: ({ page }) => routes.newGames(page === undefined ? {} : { page }),
  },
  popular: {
    title: 'Popular Games',
    description: 'The games people are playing most right now.',
    hue: 30,
    sort: 'popular',
    href: ({ page }) => routes.popularGames(page === undefined ? {} : { page }),
  },
  trending: {
    title: 'Trending Games',
    description: 'The games rising fastest this week.',
    hue: 330,
    sort: 'trending',
    href: ({ page }) => routes.trendingGames(page === undefined ? {} : { page }),
  },
};
