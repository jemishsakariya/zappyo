/**
 * P1-AD-21: the role matrix (kyp/adminpanel/testing.md section 4), for the Phase 1 and Phase 2 routes
 * (extended by P2-AD-24 with a game's own pages and a category's form, by P3-AD-09 with the homepage,
 * collections and player settings screens, by P4-AD-17 with the content and SEO screens, a page's and a
 * post's editor and revisions, a game's SEO tab and their API reads, and by P5-AD-11 with the advertising
 * screens, a game's Advertising tab and their API reads, and by P6-AD-06 to P6-AD-11 with the inboxes, the
 * developers, the Phase 6 settings groups and their API reads, and by P6-AD-09 with the submissions queue,
 * a submission's review screen and private preview and their API reads, and by P7-AD-01 to P7-AD-11 with
 * the analytics reports, the Phase 7 settings screens (Branding's media-id read included), feature flags,
 * jobs, storage and the audit log and their API reads: the Analytics Viewer opens the reports, the ad
 * screens it may read and the jobs, and nothing else). One admin per built-in role signs in
 * (with a two-factor code) and the table below says what it may open. The table is data written by hand,
 * not read from the code, so a wrong permission in the code fails here. Phase 8 grows it to every route.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import pg from 'pg';

import { expect, test } from './support/fixtures';
import { requiredEnv } from './support/test-env';

/** The built-in roles (packages/validation, SYSTEM_ROLES). Only Super Admin manages admins and roles. */
const ROLES = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
  'seo-manager',
  'advertising-manager',
  'submission-reviewer',
  'analytics-viewer',
] as const;
type RoleKey = (typeof ROLES)[number];

/** `everyone`: any signed-in admin. Otherwise the roles that may open it. */
type Allowed = 'everyone' | readonly RoleKey[];

type MatrixRow = {
  /**
   * The route, with `:me` for the signed-in admin's id, `:role` for a role's id, and `:game`, `:build` and
   * `:category` for the game, build and category seeded for the matrix, `:collection` for its collection,
   * `:page` and `:post` for its CMS page and blog post, and `:submission` for its developer submission.
   */
  route: string;
  allowed: Allowed;
};

const MANAGERS: readonly RoleKey[] = ['super-admin'];

/** The roles with `media.manage` (P2-AD-03). */
const MEDIA_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
  'advertising-manager',
];

/** The roles with `categories.manage` (P2-AD-05). */
const CATEGORY_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'seo-manager',
];

/** The roles with `games.view` (P2-AD-09): every built-in role. */
const GAME_VIEWERS: readonly RoleKey[] = ROLES;

/** The roles with `games.create` (P2-AD-10). */
const GAME_CREATORS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'submission-reviewer',
];

/** The roles with `games.delete` (P2-AD-22). */
const GAME_DELETERS: readonly RoleKey[] = ['super-admin', 'administrator', 'game-manager'];

/** The roles with `games.preview` (P2-AD-19). */
const GAME_PREVIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'submission-reviewer',
];

/** The roles with `tags.manage` (P2-AD-08): the same as the category managers. */
const TAG_MANAGERS: readonly RoleKey[] = CATEGORY_MANAGERS;

/** `settings.manage`: every role but the narrow ones (P2-AD-26). */
const SETTINGS_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator'];

/** The roles with `homepage.manage` (P3-AD-02). */
const HOMEPAGE_MANAGERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'content-manager',
];

/** The roles with `collections.manage` (P3-AD-04): the same four. */
const COLLECTION_MANAGERS: readonly RoleKey[] = HOMEPAGE_MANAGERS;

/** The content roles (P4-AD-08 to P4-AD-15): `pages.manage`, `blog.manage`, `faqs.manage` and `navigation.manage`. */
const CONTENT_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'content-manager'];

/** The roles with `seo.manage` and `redirects.manage` (P4-AD-01 to P4-AD-07). */
const SEO_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'seo-manager'];

/** A collection's editor: its managers, and SEO Managers read only for its SEO fields (decision 0025). */
const COLLECTION_EDITOR_OPENERS: readonly RoleKey[] = [...COLLECTION_MANAGERS, 'seo-manager'];

/** A CMS page's editor and its API read: `pages.manage`, and SEO Managers for its SEO fields (P4-AD-09). */
const PAGE_EDITOR_OPENERS: readonly RoleKey[] = [...CONTENT_MANAGERS, 'seo-manager'];

/** A game's SEO fields through the API: `seo.manage` or `games.edit` (decision 0025 point 2). */
const GAME_SEO_EDITORS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'seo-manager',
];

/** The roles with `ads.view` (P5-AD-01): the Analytics Viewer reads the advertising screens too. */
const ADS_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'advertising-manager',
  'analytics-viewer',
];

/** The roles with `ads.manage` (P5-AD-01 to P5-AD-09). */
const ADS_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'advertising-manager'];

/** The roles with `submissions.view` (P6-AD-11): the developers screens. */
const SUBMISSION_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'submission-reviewer',
];

/** The roles with `submissions.review` (P6-AD-03): a submission's private preview. */
const SUBMISSION_REVIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'submission-reviewer',
];

/** The roles with `contact.manage` (P6-AD-06). */
const CONTACT_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'content-manager'];

/** The roles with `reports.manage` (P6-AD-07). */
const REPORT_MANAGERS: readonly RoleKey[] = ['super-admin', 'administrator', 'game-manager'];

/** The roles with `analytics.view` (P7-AD-03). */
const ANALYTICS_VIEWERS: readonly RoleKey[] = [
  'super-admin',
  'administrator',
  'game-manager',
  'seo-manager',
  'advertising-manager',
  'analytics-viewer',
];

/** The roles with `audit-logs.view` (P7-AD-06). */
const AUDIT_VIEWERS: readonly RoleKey[] = ['super-admin', 'administrator'];

/** A well-formed id that names nothing. */
const UNKNOWN_ID = '01900000-0000-7000-8000-000000000000';

const PANEL_ROUTES: readonly MatrixRow[] = [
  { route: '/', allowed: 'everyone' },
  { route: '/account', allowed: 'everyone' },
  { route: '/account/two-factor', allowed: 'everyone' },
  { route: '/system/admin-users', allowed: MANAGERS },
  { route: '/system/admin-users/new', allowed: MANAGERS },
  { route: '/system/admin-users/:me', allowed: MANAGERS },
  { route: '/system/roles', allowed: MANAGERS },
  { route: '/system/roles/new', allowed: MANAGERS },
  { route: '/system/roles/:role', allowed: MANAGERS },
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
  { route: '/blog/posts', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/new', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/:post', allowed: CONTENT_MANAGERS },
  { route: '/blog/posts/:post/revisions', allowed: CONTENT_MANAGERS },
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
  { route: '/tags', allowed: TAG_MANAGERS },
  { route: '/games', allowed: GAME_VIEWERS },
  { route: '/games/new', allowed: GAME_CREATORS },
  { route: '/games/trash', allowed: GAME_DELETERS },
  { route: '/games/:game/basic', allowed: GAME_VIEWERS },
  { route: '/games/:game/media', allowed: GAME_VIEWERS },
  { route: '/games/:game/configuration', allowed: GAME_VIEWERS },
  { route: '/games/:game/content', allowed: GAME_VIEWERS },
  { route: '/games/:game/seo', allowed: GAME_VIEWERS },
  { route: '/games/:game/publication', allowed: GAME_VIEWERS },
  { route: '/games/:game/builds', allowed: GAME_VIEWERS },
  { route: '/games/:game/advertising', allowed: GAME_VIEWERS },
  { route: '/games/:game/builds/:build', allowed: GAME_VIEWERS },
  { route: '/games/:game/builds/:build/preview', allowed: GAME_PREVIEWERS },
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
  { route: '/games/:game/analytics', allowed: ANALYTICS_VIEWERS },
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
  { route: '/categories/:category', allowed: CATEGORY_MANAGERS },
  // The editor's tabs (P2-AD-11): a game that does not exist still shows the editor's not-found heading.
  { route: `/games/${UNKNOWN_ID}/basic`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/media`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/configuration`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/publication`, allowed: GAME_VIEWERS },
  { route: `/games/${UNKNOWN_ID}/builds`, allowed: GAME_VIEWERS },
];

/** Admin API reads behind the same permissions: the API is the real gate, not the screens. */
const API_ROUTES: readonly MatrixRow[] = [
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
  { route: '/api/v1/admin/dashboard', allowed: 'everyone' },
  // Phase 4 (P4-AD-17): the content and SEO reads.
  { route: '/api/v1/admin/pages', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/pages/:page', allowed: PAGE_EDITOR_OPENERS },
  { route: '/api/v1/admin/pages/:page/revisions', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/posts', allowed: CONTENT_MANAGERS },
  { route: '/api/v1/admin/blog/posts/:post', allowed: CONTENT_MANAGERS },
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
  {
    route: '/api/v1/admin/analytics/overview?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/games?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/games/:game?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/categories?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/search-queries?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/devices?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
  {
    route: '/api/v1/admin/analytics/traffic-sources?from=2026-12-01&to=2026-12-16',
    allowed: ANALYTICS_VIEWERS,
  },
];

/** A sidebar item that can carry a count badge: its name, then "3 (3 waiting)" when work waits. */
function counted(label: string): RegExp {
  return new RegExp(`^${label}(\\d+\\+? \\(\\d+ waiting\\))?$`);
}

/** The sidebar of each role: every built-in role sees the dashboard. */
function sidebarOf(role: RoleKey): Array<string | RegExp> {
  return [
    'Dashboard',
    ...(GAME_VIEWERS.includes(role) ? ['Games'] : []),
    ...(CATEGORY_MANAGERS.includes(role) ? ['Categories'] : []),
    ...(TAG_MANAGERS.includes(role) ? ['Tags'] : []),
    ...(COLLECTION_MANAGERS.includes(role) ? ['Collections'] : []),
    ...(MEDIA_MANAGERS.includes(role) ? ['Media'] : []),
    ...(SUBMISSION_VIEWERS.includes(role) ? [counted('Submissions'), 'Developers'] : []),
    ...(HOMEPAGE_MANAGERS.includes(role) ? ['Homepage'] : []),
    ...(CONTENT_MANAGERS.includes(role)
      ? [
          'Navigation',
          'Pages',
          'Blog posts',
          'Blog categories',
          'Blog tags',
          'Blog authors',
          'FAQs',
        ]
      : []),
    ...(SEO_MANAGERS.includes(role)
      ? ['SEO settings', 'Redirects', 'Robots and sitemap', 'Missing metadata', 'Broken links']
      : []),
    ...(ADS_VIEWERS.includes(role)
      ? ['Ads overview', 'Ad providers', 'Placements', 'Ad units', 'Campaigns']
      : []),
    ...(ADS_MANAGERS.includes(role) ? ['Ad rules', 'ads.txt', 'Consent'] : []),
    ...(ADS_VIEWERS.includes(role) ? ['Ad reports'] : []),
    ...(ANALYTICS_VIEWERS.includes(role) ? ['Analytics'] : []),
    ...(CONTACT_MANAGERS.includes(role) ? [counted('Contact messages')] : []),
    ...(REPORT_MANAGERS.includes(role) ? [counted('Game reports')] : []),
    ...(MANAGERS.includes(role) ? ['Admin users', 'Roles'] : []),
    ...(SETTINGS_MANAGERS.includes(role) ? ['Settings', 'Feature flags'] : []),
    'Jobs',
    ...(SETTINGS_MANAGERS.includes(role) ? ['Storage'] : []),
    ...(AUDIT_VIEWERS.includes(role) ? ['Audit log'] : []),
  ];
}

function mayOpen(row: MatrixRow, role: RoleKey): boolean {
  return row.allowed === 'everyone' || row.allowed.includes(role);
}

/** The `id` of the first item of a list answer, or `null`. */
function firstIdOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('data' in body)) {
    return null;
  }
  const items: unknown = body.data;
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  if (typeof first !== 'object' || first === null || !('id' in first)) {
    return null;
  }
  return typeof first.id === 'string' ? first.id : null;
}

/** A role id for `:role`, read with the session of an admin who may read roles. */
async function someRoleId(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/admin/roles?page=1&pageSize=1');
  return firstIdOf(await response.json()) ?? UNKNOWN_ID;
}

interface Seeded {
  gameId: string;
  buildId: string;
  categoryId: string;
  collectionId: string;
  pageId: string;
  postId: string;
  developerId: string;
  submissionId: string;
}

let seeded: Seeded;

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/**
 * A draft game with a READY build, a category, a draft collection, a draft CMS page, a draft blog post and
 * a developer's submission waiting for review (without files), for the routes that name one; removed
 * afterwards.
 */
test.beforeAll(async () => {
  const key = randomBytes(4).toString('hex');
  seeded = await withDatabase(async (client) => {
    const game = await client.query<{ id: string }>(
      `insert into games (id, game_key, slug, title, integration_method, updated_at)
       values (uuidv7(), $1, $2, 'Role matrix game', 'ZIP_UPLOAD', now()) returning id`,
      [`rm${key}`, `role-matrix-${key}`],
    );
    const gameId = game.rows[0]?.id ?? '';
    const build = await client.query<{ id: string }>(
      `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point, updated_at)
       values (uuidv7(), $1, 1, 'READY', $2, 'index.html', now()) returning id`,
      [gameId, `games/rm${key}/builds/`],
    );
    const category = await client.query<{ id: string }>(
      `insert into categories (id, slug, name, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const collection = await client.query<{ id: string }>(
      `insert into collections (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const contentPage = await client.query<{ id: string }>(
      `insert into content_pages (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const post = await client.query<{ id: string }>(
      `insert into blog_posts (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const developer = await client.query<{ id: string }>(
      `insert into developers (id, name, email, is_email_verified, email_verified_at, updated_at)
       values (uuidv7(), $1, $2, true, now(), now()) returning id`,
      [`Role matrix ${key}`, `role-matrix-${key}@example.test`],
    );
    const developerId = developer.rows[0]?.id ?? '';
    const submission = await client.query<{ id: string }>(
      `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                     has_distribution_rights, accepted_terms_at,
                                     accepted_terms_version, email_verified_at, idempotency_key,
                                     updated_at)
       values (uuidv7(), $1, 'PENDING_REVIEW', $2, 'A role matrix submission.', 'HTML5', true,
               now(), 'developer-terms@r1', now(), gen_random_uuid(), now())
       returning id`,
      [developerId, `Role matrix ${key}`],
    );
    return {
      gameId,
      buildId: build.rows[0]?.id ?? '',
      developerId,
      submissionId: submission.rows[0]?.id ?? '',
      categoryId: category.rows[0]?.id ?? '',
      collectionId: collection.rows[0]?.id ?? '',
      pageId: contentPage.rows[0]?.id ?? '',
      postId: post.rows[0]?.id ?? '',
    };
  });
});

test.afterAll(async () => {
  await withDatabase(async (client) => {
    await client.query('delete from games where id = $1', [seeded.gameId]);
    await client.query('delete from categories where id = $1', [seeded.categoryId]);
    await client.query('delete from collections where id = $1', [seeded.collectionId]);
    await client.query('delete from content_pages where id = $1', [seeded.pageId]);
    await client.query('delete from blog_posts where id = $1', [seeded.postId]);
    await client.query('delete from game_submissions where id = $1', [seeded.submissionId]);
    await client.query('delete from developers where id = $1', [seeded.developerId]);
  });
});

/** Puts the seeded ids in a route. */
function withSeeded(route: string): string {
  return route
    .replace(':game', seeded.gameId)
    .replace(':build', seeded.buildId)
    .replace(':category', seeded.categoryId)
    .replace(':collection', seeded.collectionId)
    .replace(':page', seeded.pageId)
    .replace(':post', seeded.postId)
    .replace(':submission', seeded.submissionId);
}

for (const role of ROLES) {
  test(`role matrix: ${role}`, async ({ page, signInAs }) => {
    // Each role visits every panel route (over 120 since Phase 7), each a page load.
    test.setTimeout(150_000);
    const admin = await signInAs({ roles: [role], twoFactor: true });
    // A role id that exists, so an allowed editor shows the role and not "does not exist".
    const roleId = MANAGERS.includes(role) ? await someRoleId(page) : UNKNOWN_ID;
    const fill = (route: string): string =>
      withSeeded(route.replace(':me', admin.id).replace(':role', roleId));

    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(
      sidebarOf(role),
    );
    // Every built-in role has dashboard.view, so each sees the games and builds numbers (P2-AD-23).
    await expect(page.getByRole('heading', { level: 2, name: 'Games and builds' })).toBeVisible();

    for (const row of PANEL_ROUTES) {
      const route = fill(row.route);
      await page.goto(route);
      const heading = page.getByRole('heading', { level: 1 });
      if (mayOpen(row, role)) {
        await expect(page, route).toHaveURL(route);
        await expect(heading, route).toBeVisible();
        await expect(heading, route).not.toHaveText('You do not have access to this page');
      } else {
        await expect(page, route).toHaveURL('/no-access');
        await expect(heading, route).toHaveText('You do not have access to this page');
      }
    }

    for (const row of API_ROUTES) {
      const route = fill(row.route);
      const response = await page.request.get(route);
      expect(response.status(), `${role} ${route}`).toBe(mayOpen(row, role) ? 200 : 403);
    }
  });
}

test('a signed-out browser is sent to sign-in from every panel route, and the API answers 401', async ({
  page,
}) => {
  const someId = UNKNOWN_ID;
  for (const row of PANEL_ROUTES) {
    const route = withSeeded(row.route.replace(':me', someId).replace(':role', someId));
    await page.goto(route);
    // The dashboard is where sign-in goes anyway, so it needs no `next`.
    const signIn = route === '/' ? '/login' : `/login?next=${encodeURIComponent(route)}`;
    await expect(page, route).toHaveURL(signIn);
  }
  for (const row of API_ROUTES) {
    const route = withSeeded(row.route.replace(':me', someId));
    const response = await page.request.get(route);
    expect(response.status(), route).toBe(401);
  }
});
