'use client';

import { useEffect } from 'react';

import { trackEvent } from '../lib/analytics';

type SearchPerformedProps = {
  /** The search text as the page searched for it; analytics normalises it (`normaliseSearchQuery`). */
  query: string;
  /** How many games matched, over every page. */
  resultCount: number;
};

/**
 * Sends `search_performed` when a search's results are shown (P7-FE-04, decision 0030 section 2): from the
 * browser, because the page is rendered on the website's server and the API cannot tell a visitor's search
 * from a render. The search page draws it on the first page of results only, so paging is not a new search.
 */
export function SearchPerformed({ query, resultCount }: SearchPerformedProps): null {
  useEffect(() => {
    trackEvent('search_performed', { query, resultCount });
  }, [query, resultCount]);
  return null;
}
