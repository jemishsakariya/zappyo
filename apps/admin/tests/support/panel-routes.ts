/**
 * Every admin route, with who may open it (kyp/adminpanel/testing.md section 4). The role matrix
 * (`role-matrix.spec.ts`) checks this table for each role; the security review, the API-outage check and the
 * bundle budget visit the same routes. The table is written by hand, not read from the code, so a wrong
 * permission in the code fails the matrix. `appRoutePatterns()` reads the app's route folders, so a screen
 * added without a row here fails too (P8-AD-01).
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';

/** The built-in roles (packages/validation, SYSTEM_ROLES). Only Super Admin manages admins and roles. */
export const BUILT_IN_ROLES = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
  'seo-manager',
  'advertising-manager',
  'submission-reviewer',
  'analytics-viewer',
] as const;

/**
 * The custom role the matrix makes through the API: one permission, `tags.manage`, and nothing else (not
 * even `dashboard.view`). It must see the Tags screen and nothing that needs another permission.
 */
export const CUSTOM_ROLE = 'custom-tags-only';
export const CUSTOM_ROLE_PERMISSION = 'tags.manage';

export const ROLES = [...BUILT_IN_ROLES, CUSTOM_ROLE] as const;
export type RoleKey = (typeof ROLES)[number];

/** `everyone`: any signed-in admin. Otherwise the roles that may open it. */
export type Allowed = 'everyone' | readonly RoleKey[];

export type MatrixRow = {
  /**
   * The route, with `:me` for the signed-in admin's id, `:role` for a role's id, and `:game`, `:build` and
   * `:category` for the game, build and category seeded for the matrix, `:collection` for its collection,
   * `:page` and `:post` for its CMS page and blog post, and `:submission` for its developer submission.
   * `UNKNOWN_ID` stands for an item that does not exist (its screen shows its not-found heading).
   */
  route: string;
  allowed: Allowed;
  /** Where an allowed admin ends up when it is not the route itself (a route that redirects). */
  landsOn?: string;
  /** Answers only in development and the tests (`ADMIN_ENABLE_GALLERY`), never in production. */
  developmentOnly?: boolean;
};

/** A well-formed id that names nothing. */
export const UNKNOWN_ID = '01900000-0000-7000-8000-000000000000';

export const MANAGERS: readonly RoleKey[] = ['super-admin'];

/** The roles with `media.manage` (P2-AD-03). */
export const MEDIA_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
  'advertising-manager',
];

/** The roles with `categories.manage` (P2-AD-05). */
export const CATEGORY_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'seo-manager',
];

/** The roles with `games.view` (P2-AD-09): every built-in role. */
export const GAME_VIEWERS: readonly RoleKey[] = BUILT_IN_ROLES;

/** The roles with `games.create` (P2-AD-10). */
export const GAME_CREATORS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'submission-reviewer',
];

/** The roles with `games.edit`, `games.publish`, `builds.*` and `games.delete` (P2-AD-12 to P2-AD-22). */
export const GAME_EDITORS: readonly RoleKey[] = ['super-admin', 'administrator', 'game-manager'];

/** The roles with `games.delete` (P2-AD-22). */
export const GAME_DELETERS: readonly RoleKey[] = GAME_EDITORS;

/** The roles with `games.preview` (P2-AD-19). */
export const GAME_PREVIEWERS: readonly RoleKey[] = GAME_CREATORS;

/** The roles with `tags.manage` (P2-AD-08): the category managers and the custom role. */
export const TAG_MANAGERS: readonly RoleKey[] = [...CATEGORY_MANAGERS, CUSTOM_ROLE];

/** `settings.manage` (P2-AD-26). */
export const SETTINGS_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator'];

/** The roles with `homepage.manage` (P3-AD-02). */
export const HOMEPAGE_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
];

/** The roles with `collections.manage` (P3-AD-04): the same four. */
export const COLLECTION_MANAGERS: readonly RoleKey[] = HOMEPAGE_MANAGERS;

/** The content roles (P4-AD-08 to P4-AD-15): `pages.manage`, `blog.manage`, `faqs.manage` and `navigation.manage`. */
export const CONTENT_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'content-manager',
];

/** The roles with `seo.manage` and `redirects.manage` (P4-AD-01 to P4-AD-07). */
export const SEO_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'seo-manager'];

/** A collection's editor: its managers, and SEO Managers read only for its SEO fields (decision 0025). */
export const COLLECTION_EDITOR_OPENERS: readonly RoleKey[] = [
  ...COLLECTION_MANAGERS,
  'seo-manager',
];

/** A CMS page's editor and its API read: `pages.manage`, and SEO Managers for its SEO fields (P4-AD-09). */
export const PAGE_EDITOR_OPENERS: readonly RoleKey[] = [...CONTENT_MANAGERS, 'seo-manager'];

/** A blog post's editor and its read: `blog.manage`, or `seo.manage` read only (decision 0025 point 3). */
export const POST_EDITOR_OPENERS: readonly RoleKey[] = [...CONTENT_MANAGERS, 'seo-manager'];

/** A game's SEO fields through the API: `seo.manage` or `games.edit` (decision 0025 point 2). */
export const GAME_SEO_EDITORS: readonly RoleKey[] = [...GAME_EDITORS, 'seo-manager'];

/** The roles with `ads.view` (P5-AD-01): the Analytics Viewer reads the advertising screens too. */
export const ADS_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'advertising-manager',
  'analytics-viewer',
];

/** The roles with `ads.manage` (P5-AD-01 to P5-AD-09). */
export const ADS_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'advertising-manager',
];

/** The roles with `submissions.view` (P6-AD-11): the developers screens. */
export const SUBMISSION_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'submission-reviewer',
];

/** The roles with `submissions.review` (P6-AD-03): a submission's private preview. */
export const SUBMISSION_REVIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'submission-reviewer',
];

/** The roles with `contact.manage` (P6-AD-06). */
export const CONTACT_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'content-manager',
];

/** The roles with `reports.manage` (P6-AD-07). */
export const REPORT_MANAGERS: readonly RoleKey[] = GAME_EDITORS;

/** The roles with `analytics.view` (P7-AD-03). */
export const ANALYTICS_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'seo-manager',
  'advertising-manager',
  'analytics-viewer',
];

/** The roles with `audit-logs.view` (P7-AD-06). */
export const AUDIT_VIEWERS: readonly RoleKey[] = ['super-admin', 'administrator'];

/** The sign-in screens (the `(auth)` route group): open without a session. */
export const SIGN_IN_ROUTES: readonly string[] = [
  '/login',
  '/login/two-factor',
  '/forgot-password',
  '/reset-password',
];

/** Every panel route (the `(panel)` route group) and who may open it. */
export const PANEL_ROUTES: readonly MatrixRow[] = [
  { route: '/', allowed: 'everyone' },
  { route: '/account', allowed: 'everyone' },
  { route: '/account/two-factor', allowed: 'everyone' },
  // Where requirePermission() sends an admin without the permission.
  { route: '/no-access', allowed: 'everyone' },
  // The building-blocks gallery (P1-AD-13): any signed-in admin, and only while ADMIN_ENABLE_GALLERY is on.
  { route: '/internal/gallery', allowed: 'everyone', developmentOnly: true },
  { route: '/system/admin-users', allowed: MANAGERS },
  { route: '/system/admin-users/new', allowed: MANAGERS },
  { route: '/system/admin-users/:me', allowed: MANAGERS },
  { route: '/system/roles', allowed: MANAGERS },
  { route: '/system/roles/new', allowed: MANAGERS },
  { route: '/system/roles/:role', allowed: MANAGERS },
  // The settings index opens its first group.
  { route: '/system/settings', allowed: SETTINGS_MANAGERS, landsOn: '/system/settings/games' },
  { route: '/system/settings/games', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/players', allowed: SETTINGS_MANAGERS },
  // Phase 6 (P6-AD-06 to P6-AD-11): the inboxes, the developers and the new settings groups. A developer
  // that does not exist shows its not-found heading.
  { route: '/system/settings/submissions', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/email', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/contact', allowed: SETTINGS_MANAGERS },
  { route: '/inbox/contact', allowed: CONTACT_MANAGERS },
  { route: '/inbox/game-reports', allowed: REPORT_MANAGERS },
  { route: '/developers', allowed: SUBMISSION_VIEWERS },
  { route: `/developers/${UNKNOWN_ID}`, allowed: SUBMISSION_VIEWERS },
  // P6-AD-02 and P6-AD-03: the queue, a submission's review screen (an unknown one shows its not-found
  // heading) and its private preview, which needs `submissions.review`.
  { route: '/submissions', allowed: SUBMISSION_VIEWERS },
  { route: '/submissions/:submission', allowed: SUBMISSION_VIEWERS },
  { route: `/submissions/${UNKNOWN_ID}`, allowed: SUBMISSION_VIEWERS },
  { route: '/submissions/:submission/preview', allowed: SUBMISSION_REVIEWERS },
  { route: '/homepage', allowed: HOMEPAGE_MANAGERS },
  { route: '/collections', allowed: COLLECTION_MANAGERS },
  { route: '/collections/new', allowed: COLLECTION_MANAGERS },
  { route: '/collections/:collection', allowed: COLLECTION_EDITOR_OPENERS },
  { route: '/media', allowed: MEDIA_MANAGERS },
  { route: '/navigation', allowed: CONTENT_MANAGERS },
  { route: '/pages', allowed: CONTENT_MANAGERS },
  { route: '/pages/new', allowed: CONTENT_MANAGERS },
  { route: '/pages/:page', allowed: PAGE_EDITOR_OPENERS },
  { route: '/pages/:page/revisions', allowed: CONTENT_MANAGERS },
  // The bins (P8-AD-11) need the permission that moves an item there: pages.manage, blog.manage.
  { route: '/pages/trash', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/new', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/:post', allowed: POST_EDITOR_OPENERS },
  { route: '/blog/posts/:post/revisions', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/trash', allowed: CONTENT_MANAGERS },
  { route: '/blog/categories', allowed: CONTENT_MANAGERS },
  { route: '/blog/tags', allowed: CONTENT_MANAGERS },
  { route: '/blog/authors', allowed: CONTENT_MANAGERS },
  { route: '/faqs', allowed: CONTENT_MANAGERS },
  { route: '/seo/settings', allowed: SEO_MANAGERS },
  { route: '/seo/redirects', allowed: SEO_MANAGERS },
  { route: '/seo/robots', allowed: SEO_MANAGERS },
  { route: '/seo/missing-metadata', allowed: SEO_MANAGERS },
  { route: '/seo/broken-links', allowed: SEO_MANAGERS },
  { route: '/categories', allowed: CATEGORY_MANAGERS },
  { route: '/categories/new', allowed: CATEGORY_MANAGERS },
  { route: '/categories/:category', allowed: CATEGORY_MANAGERS },
  { route: '/tags', allowed: TAG_MANAGERS },
  { route: '/games', allowed: GAME_VIEWERS },
  { route: '/games/new', allowed: GAME_CREATORS },
  { route: '/games/trash', allowed: GAME_DELETERS },
  // The game table's link to a game: the editor opens on its first tab.
  { route: '/games/:game', allowed: GAME_VIEWERS, landsOn: '/games/:game/basic' },
  { route: '/games/:game/basic', allowed: GAME_VIEWERS },
  { route: '/games/:game/media', allowed: GAME_VIEWERS },
  { route: '/games/:game/configuration', allowed: GAME_VIEWERS },
  { route: '/games/:game/content', allowed: GAME_VIEWERS },
  { route: '/games/:game/seo', allowed: GAME_VIEWERS },
  { route: '/games/:game/publication', allowed: GAME_VIEWERS },
  { route: '/games/:game/builds', allowed: GAME_VIEWERS },
  { route: '/games/:game/advertising', allowed: GAME_VIEWERS },
  { route: '/games/:game/analytics', allowed: ANALYTICS_VIEWERS },
  { route: '/games/:game/builds/:build', allowed: GAME_VIEWERS },
  { route: '/games/:game/builds/:build/preview', allowed: GAME_PREVIEWERS },
  // The editor's tabs (P2-AD-11): a game that does not exist still shows the editor's not-found heading.
  { route: `/games/${UNKNOWN_ID}/basic`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/media`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/configuration`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/publication`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/builds`, allowed: GAME_VIEWERS },
  // Phase 5 (P5-AD-11): the advertising screens. A provider that does not exist shows its not-found text.
  { route: '/ads', allowed: ADS_VIEWERS },
  { route: '/ads/providers', allowed: ADS_VIEWERS },
  { route: `/ads/providers/${UNKNOWN_ID}`, allowed: ADS_MANAGERS },
  { route: '/ads/placements', allowed: ADS_VIEWERS },
  { route: '/ads/units', allowed: ADS_VIEWERS },
  { route: '/ads/campaigns', allowed: ADS_VIEWERS },
  { route: '/ads/settings', allowed: ADS_MANAGERS },
  { route: '/ads/ads-txt', allowed: ADS_MANAGERS },
  { route: '/ads/consent', allowed: ADS_MANAGERS },
  { route: '/ads/reports', allowed: ADS_VIEWERS },
  // Phase 7 (P7-AD-03 to P7-AD-10): the analytics reports, the new settings screens and the System
  // screens.
  { route: '/analytics', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/games', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/errors', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/search', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/categories', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/devices', allowed: ANALYTICS_VIEWERS },
  { route: '/analytics/traffic-sources', allowed: ANALYTICS_VIEWERS },
  { route: '/system/settings/general', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/branding', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/maintenance', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/uploads', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/player-defaults', allowed: SETTINGS_MANAGERS },
  { route: '/system/settings/analytics', allowed: SETTINGS_MANAGERS },
  { route: '/system/feature-flags', allowed: SETTINGS_MANAGERS },
  { route: '/system/jobs', allowed: GAME_VIEWERS },
  { route: '/system/jobs/failed-uploads', allowed: GAME_VIEWERS },
  { route: '/system/storage', allowed: SETTINGS_MANAGERS },
  { route: '/system/audit-log', allowed: AUDIT_VIEWERS },
];

/** Admin API reads behind the same permissions: the API is the real gate, not the screens. */
export const API_READS: readonly MatrixRow[] = [
  { route: '/api/v1/admin/auth/session', allowed: 'everyone' },
  { route: '/api/v1/admin/auth/sessions', allowed: 'everyone' },
  { route: '/api/v1/admin/auth/totp', allowed: 'everyone' },
  { route: '/api/v1/admin/admin-users', allowed: MANAGERS },
  { route: '/api/v1/admin/admin-users/:me', allowed: MANAGERS },
  { route: '/api/v1/admin/roles', allowed: MANAGERS },
  { route: '/api/v1/admin/permissions', allowed: MANAGERS },
  // The media picker's list: media.manage, games.edit or categories.manage (P2-BE-07, P2-AD-03).
  { route: '/api/v1/admin/media', allowed: [...MEDIA_MANAGERS, 'seo-manager'] },
  // The category tree: categories.manage or games.view, for the games list and editor (P2-AD-09).
  { route: '/api/v1/admin/categories', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games/:game', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games/:game/runtime-config', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games/:game/publish-check', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games/:game/builds', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/games/:game/builds/:build', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/categories/:category', allowed: CATEGORY_MANAGERS },
  // `builds.upload` or `media.manage`: every role with the first also has the second.
  { route: '/api/v1/admin/upload-limits', allowed: MEDIA_MANAGERS },
  // The tag list: tags.manage or games.edit (P2-AD-12); the custom role reads it with tags.manage.
  { route: '/api/v1/admin/tags', allowed: TAG_MANAGERS },
  { route: '/api/v1/admin/settings/games', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/registration', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/player', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/games?featured=true', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/homepage/sections', allowed: HOMEPAGE_MANAGERS },
  { route: '/api/v1/admin/homepage/section-types', allowed: HOMEPAGE_MANAGERS },
  { route: '/api/v1/admin/collections', allowed: COLLECTION_MANAGERS },
  { route: '/api/v1/admin/collections/:collection', allowed: COLLECTION_EDITOR_OPENERS },
  // The dashboard's numbers: dashboard.view, which every built-in role has (P2-AD-23).
  { route: '/api/v1/admin/dashboard', allowed: BUILT_IN_ROLES },
  // Phase 4 (P4-AD-17): the content and SEO reads.
  { route: '/api/v1/admin/pages', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/pages/:page', allowed: PAGE_EDITOR_OPENERS },
  { route: '/api/v1/admin/pages/:page/revisions', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/pages?deleted=only', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/posts', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/posts/:post', allowed: POST_EDITOR_OPENERS },
  { route: '/api/v1/admin/blog/posts?deleted=only', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/categories', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/tags', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/authors', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/navigation/menus', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/navigation/link-targets', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/seo/settings', allowed: SEO_MANAGERS },
  { route: '/api/v1/admin/seo/sitemap', allowed: SEO_MANAGERS },
  { route: '/api/v1/admin/seo/reports/missing-metadata', allowed: SEO_MANAGERS },
  { route: '/api/v1/admin/seo/reports/broken-links', allowed: SEO_MANAGERS },
  { route: '/api/v1/admin/redirects', allowed: SEO_MANAGERS },
  { route: '/api/v1/admin/seo/metadata/game/:game', allowed: GAME_SEO_EDITORS },
  // Phase 5 (P5-AD-11): the advertising reads. The top bar's status is read by every signed-in admin.
  { route: '/api/v1/admin/ads/status', allowed: 'everyone' },
  { route: '/api/v1/admin/ads/overview', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/settings', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/consent', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/ads-txt', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/providers', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/placements', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/units', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/campaigns', allowed: ADS_VIEWERS },
  { route: '/api/v1/admin/ads/reports?from=2026-12-01&to=2026-12-16', allowed: ADS_VIEWERS },
  // A game's ads: games.view or ads.view, which every built-in role has.
  { route: '/api/v1/admin/games/:game/ads', allowed: GAME_VIEWERS },
  // Phase 6: the sidebar counts are read by every signed-in admin (a count it may not see is null).
  { route: '/api/v1/admin/inbox-counts', allowed: 'everyone' },
  { route: '/api/v1/admin/contact-submissions', allowed: CONTACT_MANAGERS },
  { route: '/api/v1/admin/game-reports', allowed: REPORT_MANAGERS },
  { route: '/api/v1/admin/developers', allowed: SUBMISSION_VIEWERS },
  { route: '/api/v1/admin/submissions', allowed: SUBMISSION_VIEWERS },
  { route: '/api/v1/admin/submissions/:submission', allowed: SUBMISSION_VIEWERS },
  { route: '/api/v1/admin/settings/submissions', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/email', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/contact', allowed: SETTINGS_MANAGERS },
  // Phase 7: the new settings groups, the System reads, the audit log and the analytics reports.
  { route: '/api/v1/admin/settings/general', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/maintenance', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/uploads', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/analytics', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/features', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/settings/branding', allowed: SETTINGS_MANAGERS },
  // The Branding screen's read, with media ids (P7-AD-07, P7-AD-11).
  { route: '/api/v1/admin/branding/settings', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/system/queues', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/system/jobs', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/system/failed-builds', allowed: GAME_VIEWERS },
  { route: '/api/v1/admin/system/storage-usage', allowed: SETTINGS_MANAGERS },
  { route: '/api/v1/admin/audit-logs', allowed: AUDIT_VIEWERS },
  ...[
    'overview',
    'games',
    'games/:game',
    'categories',
    'search-queries',
    'devices',
    'traffic-sources',
  ].map((report) => ({
    route: `/api/v1/admin/analytics/${report}?from=2026-12-01&to=2026-12-16`,
    allowed: ANALYTICS_VIEWERS,
  })),
];

/**
 * One state-changing call for every permission that guards a change (P8-AD-01). Each names an item that
 * does not exist, or sends a body the API refuses, so an admin who may make it gets a `4xx` other than
 * `401` and `403`, and nothing changes; an admin who may not gets `403` before the API reads the body.
 * `permission` names what the call needs; `coversPermissions()` checks every permission that changes
 * something has a row. Read-only permissions (`*.view`) have no change to refuse.
 */
export type WriteRow = {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  route: string;
  permission: string;
  allowed: readonly RoleKey[];
};

const NONE = UNKNOWN_ID;

export const API_WRITES: readonly WriteRow[] = [
  {
    method: 'POST',
    route: `/api/v1/admin/admin-users/${NONE}/disable`,
    permission: 'admin-users.manage',
    allowed: MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/roles/${NONE}`,
    permission: 'admin-users.manage',
    allowed: MANAGERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/duplicate`,
    permission: 'games.create',
    allowed: GAME_CREATORS,
  },
  {
    method: 'PATCH',
    route: `/api/v1/admin/games/${NONE}`,
    permission: 'games.edit',
    allowed: GAME_EDITORS,
  },
  {
    method: 'PUT',
    route: `/api/v1/admin/games/${NONE}/runtime-config`,
    permission: 'games.edit',
    allowed: GAME_EDITORS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/restore`,
    permission: 'games.delete',
    allowed: GAME_DELETERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/games/${NONE}`,
    permission: 'games.delete',
    allowed: GAME_DELETERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/archive`,
    permission: 'games.publish',
    allowed: GAME_EDITORS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/disable`,
    permission: 'games.publish',
    allowed: GAME_EDITORS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/builds/${NONE}/preview-token`,
    permission: 'games.preview',
    allowed: GAME_PREVIEWERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/builds/${NONE}/retry`,
    permission: 'builds.upload',
    allowed: GAME_EDITORS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/games/${NONE}/builds/${NONE}/activate`,
    permission: 'builds.activate',
    allowed: GAME_EDITORS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/games/${NONE}/builds/${NONE}`,
    permission: 'builds.delete',
    allowed: GAME_EDITORS,
  },
  {
    method: 'PATCH',
    route: `/api/v1/admin/categories/${NONE}`,
    permission: 'categories.manage',
    allowed: CATEGORY_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/tags/${NONE}`,
    permission: 'tags.manage',
    allowed: TAG_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/collections/${NONE}`,
    permission: 'collections.manage',
    allowed: COLLECTION_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/media/${NONE}`,
    permission: 'media.manage',
    allowed: MEDIA_MANAGERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/submissions/${NONE}/approve`,
    permission: 'submissions.review',
    allowed: SUBMISSION_REVIEWERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/pages/${NONE}`,
    permission: 'pages.manage',
    allowed: CONTENT_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/blog/posts/${NONE}`,
    permission: 'blog.manage',
    allowed: CONTENT_MANAGERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/pages/${NONE}/restore`,
    permission: 'pages.manage',
    allowed: CONTENT_MANAGERS,
  },
  {
    method: 'POST',
    route: `/api/v1/admin/blog/posts/${NONE}/restore`,
    permission: 'blog.manage',
    allowed: CONTENT_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/navigation/menus/${NONE}`,
    permission: 'navigation.manage',
    allowed: CONTENT_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/homepage/sections/${NONE}`,
    permission: 'homepage.manage',
    allowed: HOMEPAGE_MANAGERS,
  },
  {
    method: 'PUT',
    route: '/api/v1/admin/seo/settings',
    permission: 'seo.manage',
    allowed: SEO_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/redirects/${NONE}`,
    permission: 'redirects.manage',
    allowed: SEO_MANAGERS,
  },
  {
    method: 'DELETE',
    route: `/api/v1/admin/ads/placements/${NONE}`,
    permission: 'ads.manage',
    allowed: ADS_MANAGERS,
  },
  {
    method: 'PUT',
    route: '/api/v1/admin/ads/switch',
    permission: 'ads.manage',
    allowed: ADS_MANAGERS,
  },
  {
    method: 'PATCH',
    route: `/api/v1/admin/game-reports/${NONE}`,
    permission: 'reports.manage',
    allowed: REPORT_MANAGERS,
  },
  {
    method: 'PATCH',
    route: `/api/v1/admin/contact-submissions/${NONE}`,
    permission: 'contact.manage',
    allowed: CONTACT_MANAGERS,
  },
  {
    method: 'PUT',
    route: '/api/v1/admin/settings/games',
    permission: 'settings.manage',
    allowed: SETTINGS_MANAGERS,
  },
];

/** The FAQ routes take `faqs.manage` or the edit permission of the FAQ's owner, checked by the service. */
export const WRITE_PERMISSIONS_CHECKED_BY_SERVICES = ['faqs.manage'] as const;

/** Whether a role may open a row. */
export function mayOpen(row: { allowed: Allowed }, role: RoleKey): boolean {
  return row.allowed === 'everyone' || row.allowed.includes(role);
}

/** A route of the tables with every placeholder set to `UNKNOWN_ID`: a real URL that finds nothing. */
export function withUnknownIds(route: string): string {
  return route
    .split('/')
    .map((segment) => (segment.startsWith(':') ? UNKNOWN_ID : segment))
    .join('/');
}

/** The app's folder of screens. */
const APP_FOLDER = path.join(import.meta.dirname, '..', '..', 'app');

/** `page.tsx` files below `folder`, as routes: route groups `(…)` left out, `[param]` kept as `*`. */
function pagesBelow(folder: string, route: string): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === 'page.tsx') {
      routes.push(route === '' ? '/' : route);
    }
    // `_parts` folders hold a screen's pieces; they are never routes.
    if (!entry.isDirectory() || entry.name.startsWith('_')) {
      continue;
    }
    const isGroup = entry.name.startsWith('(') && entry.name.endsWith(')');
    const isParameter = entry.name.startsWith('[') && entry.name.endsWith(']');
    let segment = `/${entry.name}`;
    if (isGroup) {
      segment = '';
    } else if (isParameter) {
      segment = '/*';
    }
    routes.push(...pagesBelow(path.join(folder, entry.name), `${route}${segment}`));
  }
  return routes;
}

/** Every route the app answers, read from its route folders: `/games/*\/basic` for `/games/[gameId]/basic`. */
export function appRoutePatterns(): string[] {
  return pagesBelow(APP_FOLDER, '').toSorted();
}

/** A route of the tables as a pattern: every placeholder and `UNKNOWN_ID` becomes `*`, the query goes. */
export function routePattern(route: string): string {
  const [pathOnly = ''] = route.split('?');
  return pathOnly
    .split('/')
    .map((segment) => (segment.startsWith(':') || segment === UNKNOWN_ID ? '*' : segment))
    .join('/');
}
