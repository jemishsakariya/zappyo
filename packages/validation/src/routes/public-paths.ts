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
  contactUs: (): string => '/contact-us',
  /** The developer programme and the submission form (Phase 6). */
  submitGame: (): string => '/submit-game',
  /** A CMS page such as `/about-us`. */
  cmsPage: (slug: string): string => `/${segment(slug)}`,
  /** The sitemap index; its files are at `/sitemaps/{name}.xml`. */
  sitemapIndex: (): string => '/sitemap.xml',
  /**
   * The website's preview of a CMS page or blog post in any status (P4-AD-09, P4-AD-12): the admin panel
   * adds `?token=` from `POST /v1/admin/…/preview-token`, and the website reads `GET /v1/preview/…`.
   * Never indexed (`/preview/` is in `ROBOTS_ALWAYS_DISALLOWED`).
   */
  previewPage: (pageId: string): string => `/preview/pages/${segment(pageId)}`,
  previewBlogPost: (postId: string): string => `/preview/blog/posts/${segment(postId)}`,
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

/** What a public path shows: a fixed page, or one item by its slug. */
export type PublicPathMatch =
  | { kind: 'fixed' }
  | {
      kind: 'game' | 'category' | 'tag' | 'collection' | 'blogPost' | 'blogCategory' | 'cmsPage';
      slug: string;
    };

function decodedSlug(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Which page of the website a path (as `publicPaths` writes it) would show, or `null` when no page has that
 * shape. The API uses it to tell whether a path is live, for example before a redirect from it is saved.
 */
export function matchPublicPath(path: string): PublicPathMatch | null {
  if (path === '/') {
    return { kind: 'fixed' };
  }
  const parts = path.split('/').slice(1);
  if (parts.some((part) => part === '')) {
    return null;
  }
  const slugs = parts.map(decodedSlug);
  if (slugs.some((slug) => slug === null)) {
    return null;
  }
  const [first = '', second, third] = parts;
  const slug = (index: number): string => slugs[index] ?? '';
  if (parts.length === 1) {
    return isReservedSlug(first) ? { kind: 'fixed' } : { kind: 'cmsPage', slug: slug(0) };
  }
  if (parts.length === 2 && second !== undefined) {
    switch (first) {
      case 'games':
        return { kind: 'game', slug: slug(1) };
      case 'category':
        return { kind: 'category', slug: slug(1) };
      case 'tag':
        return { kind: 'tag', slug: slug(1) };
      case 'collection':
        return { kind: 'collection', slug: slug(1) };
      case 'blog':
        return isReservedBlogPostSlug(second) ? null : { kind: 'blogPost', slug: slug(1) };
      default:
        return null;
    }
  }
  if (parts.length === 3 && first === 'blog' && second === 'category' && third !== undefined) {
    return { kind: 'blogCategory', slug: slug(2) };
  }
  return null;
}
