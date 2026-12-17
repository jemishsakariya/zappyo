'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { trackEvent } from '../lib/analytics';
import { hostOf } from '../lib/arrival-entry';
import { readPageDetails } from '../lib/page-details';
import { isCountedPath } from '../lib/page-types';
import { pageViewOf } from '../lib/page-view';

/**
 * Sends one `page_view` for every page shown (P7-FE-02): the first page, every client navigation, back and
 * forward included, and a new query on the same path (another search, another page of a list). A category
 * page also sends `category_view`. The first page's referrer is where the visitor came from; after that it
 * is our own site. Admin previews and internal pages send nothing.
 */
export function PageViewTracker(): null {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const isFirstView = useRef(true);

  useEffect(() => {
    const path = window.location.pathname;
    if (!isCountedPath(path)) {
      return;
    }
    const referrerHost = hostOf(isFirstView.current ? document.referrer : window.location.href);
    isFirstView.current = false;
    const details = readPageDetails(document);
    trackEvent('page_view', pageViewOf(path, details, referrerHost));
    if (details.categoryId !== null) {
      trackEvent('category_view', { categoryId: details.categoryId });
    }
  }, [pathname, query]);

  return null;
}
