/**
 * The paths of the public website (kyp/frontend/routing-and-rendering.md section 3, decision 0025 point 4).
 * The website builds its links with these, and the API uses the same functions for canonical paths, the
 * sitemap, redirects and menus, so both always name the same URL.
 *
 * Paths only: no host, no query, no trailing slash. Slugs are encoded. The website adds `?page=` and
 * `?sort=` itself (`apps/web/lib/routes.ts`).
 */

function segment(slug: string): string {
  return encodeURIComponent(slug);
}

export const publicPaths = {
  home: (): string => '/',
  games: (): string => '/games',
  game: (slug: string): string => `/games/${segment(slug)}`,
  category: (slug: string): string => `/category/${segment(slug)}`,
  tag: (slug: string): string => `/tag/${segment(slug)}`,
  collection: (slug: string): string => `/collection/${segment(slug)}`,
  newGames: (): string => '/new-games',
  popularGames: (): string => '/popular-games',
  trendingGames: (): string => '/trending-games',
  search: (): string => '/search',
  blog: (): string => '/blog',
  blogPost: (slug: string): string => `/blog/${segment(slug)}`,
  blogCategory: (slug: string): string => `/blog/category/${segment(slug)}`,
  faq: (): string => '/faq',
  /** A CMS page such as `/about-us`. */
  cmsPage: (slug: string): string => `/${segment(slug)}`,
} as const;

/**
 * First-level paths the website (or the proxy in front of it) uses itself. A CMS page (`/{slug}`) may not
 * take one of these; a test in the website checks that every first-level folder of `apps/web/app` is here.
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
  'admin',
  'preview',
] as const;

/** Whether a CMS page slug would clash with a path the website uses itself. */
export function isReservedSlug(slug: string): boolean {
  const lower = slug.toLowerCase();
  return RESERVED_SLUGS.some((reserved) => reserved === lower);
}

/** Second-level paths under `/blog` that are not posts (`/blog/category/…`, `/blog/page/…`). */
export const RESERVED_BLOG_POST_SLUGS = ['category', 'page'] as const;

export function isReservedBlogPostSlug(slug: string): boolean {
  const lower = slug.toLowerCase();
  return RESERVED_BLOG_POST_SLUGS.some((reserved) => reserved === lower);
}
