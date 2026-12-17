/**
 * The `page_view` of one page shown (P7-FE-02; kyp/backend/analytics.md section 2): the path without its
 * query string or fragment, the page's kind and the referrer's host only, plus the game's id on a game page.
 */
import { ANALYTICS_PATH_MAX_LENGTH } from '@zappyo/validation';

import type { BrowserEventProperties } from './analytics-client';
import type { PageDetails } from './page-details';
import { pageTypeOfPath } from './page-types';

/** The properties of the page view of `pathname` (`location.pathname`: already without query string). */
export function pageViewOf(
  pathname: string,
  details: PageDetails,
  referrerHost: string | null,
): BrowserEventProperties<'page_view'> {
  const pageType = details.pageType ?? pageTypeOfPath(pathname);
  return {
    path: pathname.slice(0, ANALYTICS_PATH_MAX_LENGTH),
    pageType,
    referrerHost,
    ...(pageType === 'GAME' && details.gameId !== null ? { gameId: details.gameId } : {}),
  };
}
