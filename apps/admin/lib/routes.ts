/*
 * Every admin route as a function (kyp/adminpanel/conventions.md section 8). Components call
 * `routes.login()` and never write a path by hand. Each phase adds the routes of its screens.
 */

/** Adds `?next=<path>` when there is a page to return to. */
function withNext(path: string, next: string | null | undefined): string {
  return next === null || next === undefined || next === '/'
    ? path
    : `${path}?next=${encodeURIComponent(next)}`;
}

/** The game editor's tabs, each its own route (kyp/adminpanel/screens.md, `/games/[gameId]/…`). */
export type GameEditorTab =
  | 'basic'
  | 'media'
  | 'configuration'
  | 'content'
  | 'seo'
  | 'publication'
  | 'builds'
  | 'advertising'
  | 'analytics';

/** The settings groups that have a screen (kyp/adminpanel/screens.md, `/system/settings/[group]`). */
export type SettingsGroup =
  | 'general'
  | 'branding'
  | 'maintenance'
  | 'uploads'
  | 'games'
  | 'player-defaults'
  | 'players'
  | 'submissions'
  | 'email'
  | 'contact'
  | 'analytics';

/** The analytics reports under `/analytics` (P7-AD-04; kyp/adminpanel/screens.md, Insights). */
export type AnalyticsReport =
  'games' | 'errors' | 'categories' | 'search' | 'devices' | 'traffic-sources';

/** `?open={id}`: the item whose drawer is open over an inbox (BE-0028: the staff emails link to it). */
export const OPEN_ITEM_PARAMETER = 'open';

/** `path`, with `?open={id}` when an item is named. */
function withOpenItem(path: string, itemId: string | undefined): string {
  return itemId === undefined
    ? path
    : `${path}?${OPEN_ITEM_PARAMETER}=${encodeURIComponent(itemId)}`;
}

/**
 * The public website's address of an item, for "View on site" (P3-AD-08). `origin` is the website's
 * origin (`WEB_ORIGIN`, from `usePanelConfig()`); the paths are the website's own (apps/web/lib/routes.ts).
 */
export const publicSite = {
  game: (origin: string, slug: string): string => `${origin}/games/${encodeURIComponent(slug)}`,
  category: (origin: string, slug: string): string =>
    `${origin}/category/${encodeURIComponent(slug)}`,
  collection: (origin: string, slug: string): string =>
    `${origin}/collection/${encodeURIComponent(slug)}`,
};

export const routes = {
  dashboard: (): string => '/',
  login: (next?: string | null): string => withNext('/login', next),
  loginTwoFactor: (next?: string | null): string => withNext('/login/two-factor', next),
  forgotPassword: (): string => '/forgot-password',
  resetPassword: (): string => '/reset-password',
  account: (): string => '/account',
  accountTwoFactor: (): string => '/account/two-factor',
  noAccess: (): string => '/no-access',
  media: (): string => '/media',
  games: (): string => '/games',
  newGame: (): string => '/games/new',
  /** The games in the bin (kyp/adminpanel/screens.md, `/games/trash`). */
  gamesBin: (): string => '/games/trash',
  game: (gameId: string): string => `/games/${encodeURIComponent(gameId)}`,
  gameTab: (gameId: string, tab: GameEditorTab): string =>
    `/games/${encodeURIComponent(gameId)}/${tab}`,
  gameBuild: (gameId: string, buildId: string): string =>
    `/games/${encodeURIComponent(gameId)}/builds/${encodeURIComponent(buildId)}`,
  /** The private preview of a build; reach it with a full page load (`isBuildPreviewPath`). */
  gameBuildPreview: (gameId: string, buildId: string): string =>
    `/games/${encodeURIComponent(gameId)}/builds/${encodeURIComponent(buildId)}/preview`,
  categories: (): string => '/categories',
  newCategory: (): string => '/categories/new',
  category: (categoryId: string): string => `/categories/${encodeURIComponent(categoryId)}`,
  tags: (): string => '/tags',
  /** The tags screen with one tag's edit dialog open (P4-AD-06: the SEO reports link it). */
  editTag: (tagId: string): string => `/tags?edit=${encodeURIComponent(tagId)}`,
  collections: (): string => '/collections',
  newCollection: (): string => '/collections/new',
  collection: (collectionId: string): string => `/collections/${encodeURIComponent(collectionId)}`,
  /** The homepage sections (kyp/adminpanel/screens.md, `/homepage`). */
  homepage: (): string => '/homepage',
  /** The site-wide SEO values (kyp/adminpanel/screens.md, `/seo/settings`). */
  seoSettings: (): string => '/seo/settings',
  /** Old paths sent to new ones (kyp/adminpanel/screens.md, `/seo/redirects`). */
  redirects: (): string => '/seo/redirects',
  /** The robots rules, the indexing rules and the sitemap status (`/seo/robots`). */
  robots: (): string => '/seo/robots',
  /** The SEO reports (`/seo/missing-metadata`, `/seo/broken-links`). */
  missingMetadata: (): string => '/seo/missing-metadata',
  brokenLinks: (): string => '/seo/broken-links',
  /** The CMS pages (P4-AD-08, P4-AD-09). */
  pages: (): string => '/pages',
  newPage: (): string => '/pages/new',
  /** The pages in the bin (P8-AD-11). */
  pagesBin: (): string => '/pages/trash',
  page: (pageId: string): string => `/pages/${encodeURIComponent(pageId)}`,
  pageRevisions: (pageId: string): string => `/pages/${encodeURIComponent(pageId)}/revisions`,
  /** The blog posts (P4-AD-11, P4-AD-12). */
  blogPosts: (): string => '/blog/posts',
  newBlogPost: (): string => '/blog/posts/new',
  /** The blog posts in the bin (P8-AD-11). */
  blogPostsBin: (): string => '/blog/posts/trash',
  blogPost: (postId: string): string => `/blog/posts/${encodeURIComponent(postId)}`,
  blogPostRevisions: (postId: string): string =>
    `/blog/posts/${encodeURIComponent(postId)}/revisions`,
  /** The blog's categories, tags and authors (P4-AD-13). */
  blogCategories: (): string => '/blog/categories',
  blogTags: (): string => '/blog/tags',
  blogAuthors: (): string => '/blog/authors',
  /** The FAQ groups (P4-AD-14). */
  faqs: (): string => '/faqs',
  /** The website's menus (P4-AD-16). */
  navigation: (): string => '/navigation',
  /** The advertising screens (P5-AD-01 to P5-AD-10, kyp/adminpanel/screens.md, Advertising). */
  ads: (): string => '/ads',
  adProviders: (): string => '/ads/providers',
  adProvider: (providerId: string): string => `/ads/providers/${encodeURIComponent(providerId)}`,
  adPlacements: (): string => '/ads/placements',
  adUnits: (): string => '/ads/units',
  adCampaigns: (): string => '/ads/campaigns',
  adRules: (): string => '/ads/settings',
  adsTxt: (): string => '/ads/ads-txt',
  adConsent: (): string => '/ads/consent',
  adReports: (): string => '/ads/reports',
  /** The developer submissions queue (P6-AD-02). */
  submissions: (): string => '/submissions',
  /** One submission's review screen (P6-AD-03). */
  submission: (submissionId: string): string => `/submissions/${encodeURIComponent(submissionId)}`,
  /** A submission's private preview; reach it with a full page load (`isPreviewPath`). */
  submissionPreview: (submissionId: string): string =>
    `/submissions/${encodeURIComponent(submissionId)}/preview`,
  /** The developers who submitted games (P6-AD-11). */
  developers: (): string => '/developers',
  developer: (developerId: string): string => `/developers/${encodeURIComponent(developerId)}`,
  /** The contact inbox, with one message's drawer open when named (P6-AD-06). */
  contactInbox: (contactSubmissionId?: string): string =>
    withOpenItem('/inbox/contact', contactSubmissionId),
  /** The game reports inbox, with one report's drawer open when named (P6-AD-07). */
  gameReportsInbox: (reportId?: string): string => withOpenItem('/inbox/game-reports', reportId),
  adminUsers: (): string => '/system/admin-users',
  newAdminUser: (): string => '/system/admin-users/new',
  adminUser: (adminUserId: string): string =>
    `/system/admin-users/${encodeURIComponent(adminUserId)}`,
  roles: (): string => '/system/roles',
  newRole: (): string => '/system/roles/new',
  role: (roleId: string): string => `/system/roles/${encodeURIComponent(roleId)}`,
  /** The settings screen, which opens on its first group. */
  settings: (): string => '/system/settings',
  settingsGroup: (group: SettingsGroup): string => `/system/settings/${group}`,
  /** The feature flags (P7-AD-08). */
  featureFlags: (): string => '/system/feature-flags',
  /** The audit log, with one entry's drawer open when named (P7-AD-06). */
  auditLog: (auditLogId?: string): string => withOpenItem('/system/audit-log', auditLogId),
  /** The background jobs and failed uploads (P7-AD-09). */
  jobs: (): string => '/system/jobs',
  /** The builds that failed or were rejected, beside the jobs (P7-AD-09). */
  failedUploads: (): string => '/system/jobs/failed-uploads',
  /** The storage use (P7-AD-10). */
  storage: (): string => '/system/storage',
  /** The analytics overview and its reports (P7-AD-03, P7-AD-04). */
  analytics: (): string => '/analytics',
  analyticsReport: (report: AnalyticsReport): string => `/analytics/${report}`,
};

const BUILD_PREVIEW_PATH = /^\/games\/[^/]+\/builds\/[^/]+\/preview\/?$/;
const SUBMISSION_PREVIEW_PATH = /^\/submissions\/[^/]+\/preview\/?$/;

/** Whether the address is a game build's private preview (P2-AD-19), inside the game editor. */
export function isBuildPreviewPath(pathname: string): boolean {
  return BUILD_PREVIEW_PATH.test(pathname);
}

/** Whether the address is a developer submission's private preview (P6-AD-03). */
export function isSubmissionPreviewPath(pathname: string): boolean {
  return SUBMISSION_PREVIEW_PATH.test(pathname);
}

/**
 * Whether the address is a private preview, of a build or of a submission: the only pages whose Content
 * Security Policy lets them frame the game hosts (kyp/adminpanel/security.md section 8, AD-0011, decision
 * 0028 section 9). The policy belongs to the document, so a preview must be loaded in full, never reached
 * by a client-side route change.
 */
export function isPreviewPath(pathname: string): boolean {
  return isBuildPreviewPath(pathname) || isSubmissionPreviewPath(pathname);
}
