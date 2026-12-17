import type { JSX } from 'react';

import { CATEGORY_ID_ATTRIBUTE, GAME_ID_ATTRIBUTE, PAGE_TYPE_ATTRIBUTE } from '../lib/page-details';
import type { AnalyticsPageType } from '../lib/page-types';

export type AnalyticsPageMarkerProps = {
  /** The page's kind, when the path alone cannot tell (the 404 page). */
  pageType: AnalyticsPageType;
  /** The game of a game page; `null` when the API gave no id. */
  gameId?: string | null;
  /** The category of a category page: its page views also send `category_view`. */
  categoryId?: string | null;
};

/**
 * Tells the page view what the path cannot (P7-FE-02): the page's kind, its game or its category. A
 * hidden, empty element drawn on the server with the page, read by `PageViewTracker` after each navigation.
 */
export function AnalyticsPageMarker({
  pageType,
  gameId = null,
  categoryId = null,
}: AnalyticsPageMarkerProps): JSX.Element {
  const attributes = {
    [PAGE_TYPE_ATTRIBUTE]: pageType,
    ...(gameId === null ? {} : { [GAME_ID_ATTRIBUTE]: gameId }),
    ...(categoryId === null ? {} : { [CATEGORY_ID_ATTRIBUTE]: categoryId }),
  };
  return <span hidden {...attributes} />;
}
