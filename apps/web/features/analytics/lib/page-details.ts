/**
 * What a page says about itself for analytics, through `AnalyticsPageMarker`'s data attributes: its kind
 * (the 404 page), the game of a game page and the category of a category page. The page view sent after a
 * navigation reads them from the page just drawn: a page and the address it shows are always put on the
 * screen together (no route of the website has a `loading.tsx`).
 */
import { ANALYTICS_PAGE_TYPES, IdSchema } from '@zappyo/validation';

import type { AnalyticsPageType } from './page-types';

/** The attributes the marker writes. */
export const PAGE_TYPE_ATTRIBUTE = 'data-analytics-page-type';
export const GAME_ID_ATTRIBUTE = 'data-analytics-game-id';
export const CATEGORY_ID_ATTRIBUTE = 'data-analytics-category-id';

/** What the marker of the page on screen says; each part `null` when it says nothing. */
export interface PageDetails {
  readonly pageType: AnalyticsPageType | null;
  readonly gameId: string | null;
  readonly categoryId: string | null;
}

export const NO_PAGE_DETAILS: PageDetails = { pageType: null, gameId: null, categoryId: null };

function pageTypeOf(value: string | null): AnalyticsPageType | null {
  return ANALYTICS_PAGE_TYPES.find((pageType) => pageType === value) ?? null;
}

function idOf(value: string | null): string | null {
  return IdSchema.safeParse(value).success ? value : null;
}

/** Reads the marker of the page on screen; nothing when it has none. */
export function readPageDetails(root: ParentNode): PageDetails {
  const marker = root.querySelector(`[${PAGE_TYPE_ATTRIBUTE}]`);
  if (marker === null) {
    return NO_PAGE_DETAILS;
  }
  return {
    pageType: pageTypeOf(marker.getAttribute(PAGE_TYPE_ATTRIBUTE)),
    gameId: idOf(marker.getAttribute(GAME_ID_ATTRIBUTE)),
    categoryId: idOf(marker.getAttribute(CATEGORY_ID_ATTRIBUTE)),
  };
}
