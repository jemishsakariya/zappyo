import type { Metadata } from 'next';

import { getConfig } from './config';

type RobotsWish = { readonly index: boolean; readonly follow: boolean };

/**
 * The robots rule for a page. A page's own `robots` replaces the layout's, so every page that sets one goes
 * through here: outside production (`WEB_ALLOW_INDEXING` off) the answer is always `noindex, nofollow`,
 * whatever the page asks for (kyp/frontend/seo.md section 5).
 */
export function robotsFor(
  wish: RobotsWish,
  allowIndexing = getConfig().allowIndexing,
): Metadata['robots'] {
  return allowIndexing
    ? { index: wish.index, follow: wish.follow }
    : { index: false, follow: false };
}
