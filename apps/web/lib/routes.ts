/*
 * Every URL of the public website, as functions (kyp/frontend/routing-and-rendering.md section 3). This is
 * the only place that knows site paths: components call `routes.game(slug)` and never write a URL by hand.
 *
 * Rules: no trailing slash; page 1 and the default sort add nothing to the URL (`?page=1` is never linked);
 * slugs and search text are encoded.
 */
import { publicPaths } from '@zappyo/validation';

/** The sorts of a game list (section 4). */
export const GAME_SORTS = ['popular', 'new', 'rated'] as const;
export type GameSort = (typeof GAME_SORTS)[number];

/** The sort a game list uses when the URL has none. */
export const DEFAULT_GAME_SORT: GameSort = 'popular';

/** Where a visitor is in a list. Leave a field out for its default. */
export type ListPosition = {
  /** Whole number from 1. */
  page?: number;
  sort?: GameSort;
};

/** A position in a list that has pages but no sort switch. */
export type PagePosition = Pick<ListPosition, 'page'>;

/**
 * First-level paths the website uses itself, shared with the API (decision 0025 point 4). A CMS page
 * (`/{slug}`) may not take one of these; the backend refuses the same list.
 */
export { isReservedSlug, RESERVED_SLUGS } from '@zappyo/validation';

function checkedPage(page: number | undefined): number {
  if (page === undefined) {
    return 1;
  }
  if (!Number.isInteger(page) || page < 1) {
    throw new RangeError(`A page number must be a whole number from 1, got ${page}.`);
  }
  return page;
}

/**
 * Adds `sort` and `page` to a list path, leaving out the defaults, so every list position has exactly one
 * URL.
 */
export function withListQuery(
  path: string,
  position: ListPosition = {},
  defaultSort: GameSort = DEFAULT_GAME_SORT,
): string {
  const query = new URLSearchParams();
  if (position.sort !== undefined && position.sort !== defaultSort) {
    query.set('sort', position.sort);
  }
  const page = checkedPage(position.page);
  if (page > 1) {
    query.set('page', String(page));
  }
  const queryString = query.toString();
  return queryString === '' ? path : `${path}?${queryString}`;
}

export const routes = {
  home: (): string => publicPaths.home(),

  // Catalog
  games: (position?: ListPosition): string => withListQuery(publicPaths.games(), position),
  game: (slug: string): string => publicPaths.game(slug),
  category: (slug: string, position?: ListPosition): string =>
    withListQuery(publicPaths.category(slug), position),
  tag: (slug: string, position?: ListPosition): string =>
    withListQuery(publicPaths.tag(slug), position),
  collection: (slug: string, position?: PagePosition): string =>
    withListQuery(publicPaths.collection(slug), position),
  newGames: (position?: PagePosition): string => withListQuery(publicPaths.newGames(), position),
  popularGames: (position?: PagePosition): string =>
    withListQuery(publicPaths.popularGames(), position),
  trendingGames: (position?: PagePosition): string =>
    withListQuery(publicPaths.trendingGames(), position),
  /** The search page; without text it is the empty search page. */
  search: (text?: string, position?: PagePosition): string => {
    const query = new URLSearchParams();
    const trimmed = text?.trim() ?? '';
    if (trimmed !== '') {
      query.set('q', trimmed);
    }
    const page = checkedPage(position?.page);
    if (page > 1) {
      query.set('page', String(page));
    }
    const queryString = query.toString();
    return queryString === '' ? publicPaths.search() : `${publicPaths.search()}?${queryString}`;
  },

  // Personal
  favorites: (): string => '/favorites',
  recentlyPlayed: (): string => '/recently-played',
  /** `next`: the page to return to after logging in (checked again by the login page). */
  login: (next?: string): string =>
    next === undefined ? '/login' : `/login?${new URLSearchParams({ next }).toString()}`,
  register: (): string => '/register',
  account: (): string => '/account',
  forgotPassword: (): string => '/forgot-password',
  resetPassword: (): string => '/reset-password',
  verifyEmail: (): string => '/verify-email',

  // Content
  blog: (position?: PagePosition): string => withListQuery(publicPaths.blog(), position),
  blogPost: (slug: string): string => publicPaths.blogPost(slug),
  blogCategory: (slug: string, position?: PagePosition): string =>
    withListQuery(publicPaths.blogCategory(slug), position),
  faq: (): string => publicPaths.faq(),
  /** A CMS page such as `/about-us`. */
  cmsPage: (slug: string): string => publicPaths.cmsPage(slug),
  contactUs: (): string => publicPaths.contactUs(),
  submitGame: (): string => publicPaths.submitGame(),
  submitGameVerify: (): string => '/submit-game/verify',
  submitGameStatus: (): string => '/submit-game/status',

  // System
  robots: (): string => '/robots.txt',
  sitemapIndex: (): string => '/sitemap.xml',
  sitemap: (name: string): string => `/sitemaps/${encodeURIComponent(name)}.xml`,
  adsTxt: (): string => '/ads.txt',
} as const;
