import type { SortOption } from '@zappyo/ui';

import { GAME_SORTS, type GameSort } from '@/lib/routes';

/** The sort switch's labels, in its order (ui-ux-design-system.md 7.3). */
export const SORT_LABELS: Readonly<Record<GameSort, string>> = {
  popular: 'Popular',
  new: 'Newest',
  rated: 'Top rated',
};

/**
 * The options of a list's sort switch. `hrefForSort` gives the list's URL with that sort and no page, so a
 * new sort always starts again at page 1; the list keeps everything else about itself (its slug, the
 * search text).
 */
export function sortOptions(hrefForSort: (sort: GameSort) => string): SortOption[] {
  return GAME_SORTS.map((sort) => ({
    value: sort,
    label: SORT_LABELS[sort],
    href: hrefForSort(sort),
  }));
}
