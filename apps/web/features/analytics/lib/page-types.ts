/**
 * Which kind of page a path is (`pageType` of `page_view`, `ANALYTICS_PAGE_TYPES`), from the path alone
 * (kyp/frontend/routing-and-rendering.md section 3). A page that knows more (the game page, the 404 page)
 * says so with `AnalyticsPageMarker`, which wins over this. Admin previews and internal pages are never
 * counted.
 */
import type { ANALYTICS_PAGE_TYPES } from '@zappyo/validation';

/** One kind of page (`ANALYTICS_PAGE_TYPES`). */
export type AnalyticsPageType = (typeof ANALYTICS_PAGE_TYPES)[number];

/** The first path segments of each kind of page that has a fixed address. */
const PAGE_TYPE_BY_FIRST_SEGMENT: Readonly<Record<string, AnalyticsPageType>> = {
  games: 'GAME_LIST',
  'new-games': 'GAME_LIST',
  'popular-games': 'GAME_LIST',
  'trending-games': 'GAME_LIST',
  category: 'CATEGORY',
  tag: 'TAG',
  collection: 'COLLECTION',
  search: 'SEARCH',
  faq: 'FAQ',
  'contact-us': 'CONTACT',
  'submit-game': 'SUBMIT_GAME',
  // The visitor's own pages: favorites and recently played live on the device, the rest is the account.
  favorites: 'ACCOUNT',
  'recently-played': 'ACCOUNT',
  login: 'ACCOUNT',
  register: 'ACCOUNT',
  account: 'ACCOUNT',
  'forgot-password': 'ACCOUNT',
  'reset-password': 'ACCOUNT',
  'verify-email': 'ACCOUNT',
};

/** Paths that are not visitor pages: the admin previews of drafts and the internal pages. */
const UNCOUNTED_FIRST_SEGMENTS: ReadonlySet<string> = new Set(['preview', 'internal']);

function segmentsOf(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}

/** Whether a page view is sent for this path at all. */
export function isCountedPath(path: string): boolean {
  const [first] = segmentsOf(path);
  return first === undefined || !UNCOUNTED_FIRST_SEGMENTS.has(first);
}

/** The kind of page at this path, from the path alone. */
export function pageTypeOfPath(path: string): AnalyticsPageType {
  const segments = segmentsOf(path);
  const [first, second] = segments;
  if (first === undefined) {
    return 'HOME';
  }
  if (first === 'games' && second !== undefined) {
    return 'GAME';
  }
  if (first === 'blog') {
    return second === undefined || second === 'category' ? 'BLOG' : 'BLOG_POST';
  }
  const fixed = PAGE_TYPE_BY_FIRST_SEGMENT[first];
  if (fixed !== undefined) {
    return fixed;
  }
  // A CMS page is one segment (`/about-us`); anything deeper is no page of ours.
  return segments.length === 1 ? 'CMS_PAGE' : 'OTHER';
}
