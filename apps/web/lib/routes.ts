/*
 * Every URL of the public website, as functions (kyp/frontend/routing-and-rendering.md section 3). This is
 * the only place that knows site paths: components call `routes.game(slug)` and never write a URL by hand.
 *
 * Rules: no trailing slash; page 1 and the default sort add nothing to the URL (`?page=1` is never linked);
 * slugs and search text are encoded.
 */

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
 * First-level paths the website uses itself. A CMS page (`/{slug}`) may not take one of these; the backend
 * refuses the same list.
 */
export const RESERVED_SLUGS = [
  'games',
  'category',
  'tag',
  'collection',
  'blog',
  'search',
  'favorites',
  'recently-played',
  'login',
  'register',
  'account',
  'forgot-password',
  'reset-password',
  'verify-email',
  'faq',
  'submit-game',
  'contact-us',
  'new-games',
  'popular-games',
  'trending-games',
  'api',
  'internal',
  'sitemaps',
] as const;

/** Whether a CMS page slug would clash with a route of the website. */
export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.some((reserved) => reserved === slug.toLowerCase());
}

function segment(slug: string): string {
  return encodeURIComponent(slug);
}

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
  home: (): string => '/',

  // Catalog
  games: (position?: ListPosition): string => withListQuery('/games', position),
  game: (slug: string): string => `/games/${segment(slug)}`,
  category: (slug: string, position?: ListPosition): string =>
    withListQuery(`/category/${segment(slug)}`, position),
  tag: (slug: string, position?: ListPosition): string =>
    withListQuery(`/tag/${segment(slug)}`, position),
  collection: (slug: string, position?: PagePosition): string =>
    withListQuery(`/collection/${segment(slug)}`, position),
  newGames: (position?: PagePosition): string => withListQuery('/new-games', position),
  popularGames: (position?: PagePosition): string => withListQuery('/popular-games', position),
  trendingGames: (position?: PagePosition): string => withListQuery('/trending-games', position),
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
    return queryString === '' ? '/search' : `/search?${queryString}`;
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
  blog: (position?: PagePosition): string => withListQuery('/blog', position),
  blogPost: (slug: string): string => `/blog/${segment(slug)}`,
  blogCategory: (slug: string, position?: PagePosition): string =>
    withListQuery(`/blog/category/${segment(slug)}`, position),
  faq: (): string => '/faq',
  /** A CMS page such as `/about-us`. */
  cmsPage: (slug: string): string => `/${segment(slug)}`,
  contactUs: (): string => '/contact-us',
  submitGame: (): string => '/submit-game',
  submitGameVerify: (): string => '/submit-game/verify',

  // System
  robots: (): string => '/robots.txt',
  sitemapIndex: (): string => '/sitemap.xml',
  sitemap: (name: string): string => `/sitemaps/${segment(name)}.xml`,
  adsTxt: (): string => '/ads.txt',
} as const;
