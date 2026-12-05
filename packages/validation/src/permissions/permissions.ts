/**
 * The fixed permission list and the eight built-in roles (kyp/backend/auth-and-permissions.md section 10).
 * This is the one copy in code: the seed writes it to the database, the API's permission guard checks
 * against it and the admin panel uses the same keys to show or hide controls.
 *
 * To add a permission: add it here and to the table in auth-and-permissions.md, then run `pnpm db:seed`.
 * A new permission is also given to the built-in roles listed for it below.
 */
import { z } from 'zod';

interface PermissionDefinition {
  readonly key: string;
  readonly group: string;
  readonly description: string;
}

export const PERMISSIONS = [
  { key: 'dashboard.view', group: 'Dashboard', description: 'See the admin dashboard' },
  { key: 'games.view', group: 'Games', description: 'See games and their builds' },
  { key: 'games.create', group: 'Games', description: 'Create and duplicate games' },
  {
    key: 'games.edit',
    group: 'Games',
    description: 'Edit game details, content, media, runtime config',
  },
  { key: 'games.delete', group: 'Games', description: 'Soft delete and restore games' },
  {
    key: 'games.publish',
    group: 'Games',
    description: 'Publish, schedule, unpublish, archive, emergency disable',
  },
  { key: 'games.preview', group: 'Games', description: 'Get a private preview URL for a build' },
  {
    key: 'builds.upload',
    group: 'Builds',
    description: 'Upload builds, retry, cancel, override detection',
  },
  {
    key: 'builds.activate',
    group: 'Builds',
    description: 'Make a build active (publish a version or roll back)',
  },
  { key: 'builds.delete', group: 'Builds', description: 'Delete inactive builds' },
  {
    key: 'categories.manage',
    group: 'Catalogue',
    description: 'Create, edit, reorder, merge, delete categories',
  },
  { key: 'tags.manage', group: 'Catalogue', description: 'Create, edit, merge, delete tags' },
  { key: 'collections.manage', group: 'Catalogue', description: 'Manage curated collections' },
  { key: 'media.manage', group: 'Media', description: 'Upload and manage media assets' },
  {
    key: 'submissions.view',
    group: 'Submissions',
    description: 'See developer submissions and developers',
  },
  {
    key: 'submissions.review',
    group: 'Submissions',
    description: 'Add notes, request changes, approve, reject, convert',
  },
  { key: 'pages.manage', group: 'Content', description: 'Manage CMS pages' },
  {
    key: 'blog.manage',
    group: 'Content',
    description: 'Manage blog posts, authors, blog categories and tags',
  },
  { key: 'faqs.manage', group: 'Content', description: 'Manage FAQ groups and questions' },
  {
    key: 'navigation.manage',
    group: 'Content',
    description: 'Manage header, sidebar and footer menus',
  },
  { key: 'homepage.manage', group: 'Content', description: 'Manage homepage sections' },
  {
    key: 'seo.manage',
    group: 'SEO',
    description: 'Manage SEO settings, per-page metadata and SEO reports',
  },
  { key: 'redirects.manage', group: 'SEO', description: 'Manage URL redirects' },
  { key: 'ads.view', group: 'Advertising', description: 'See ad configuration and reports' },
  {
    key: 'ads.manage',
    group: 'Advertising',
    description: 'Change providers, placements, units, campaigns, ad settings',
  },
  { key: 'analytics.view', group: 'Analytics', description: 'See analytics reports' },
  { key: 'reports.manage', group: 'Support', description: 'Handle game problem reports' },
  { key: 'contact.manage', group: 'Support', description: 'Handle contact messages' },
  { key: 'settings.manage', group: 'Platform', description: 'Change global platform settings' },
  {
    key: 'admin-users.manage',
    group: 'Platform',
    description: 'Manage admin accounts, roles and two-factor resets',
  },
  { key: 'audit-logs.view', group: 'Platform', description: 'See the audit log' },
] as const satisfies readonly PermissionDefinition[];

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSIONS.map(
  (permission) => permission.key,
);

export const PermissionKeySchema = z.enum(PERMISSION_KEYS);

interface SystemRoleDefinition {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  /** `'all'`: the role always holds every permission, including ones added later. */
  readonly permissions: 'all' | readonly PermissionKey[];
}

export const SUPER_ADMIN_ROLE_KEY = 'super-admin';

export const SYSTEM_ROLES = [
  {
    key: SUPER_ADMIN_ROLE_KEY,
    name: 'Super Admin',
    description: 'Every permission, including admin accounts and roles.',
    permissions: 'all',
  },
  {
    key: 'administrator',
    name: 'Administrator',
    description: 'Runs the whole platform except admin accounts and roles.',
    permissions: PERMISSION_KEYS.filter((key) => key !== 'admin-users.manage'),
  },
  {
    key: 'game-manager',
    name: 'Game Manager',
    description: 'Games, builds, catalogue and game reports.',
    permissions: [
      'dashboard.view',
      'games.view',
      'games.create',
      'games.edit',
      'games.delete',
      'games.publish',
      'games.preview',
      'builds.upload',
      'builds.activate',
      'builds.delete',
      'categories.manage',
      'tags.manage',
      'collections.manage',
      'media.manage',
      'submissions.view',
      'homepage.manage',
      'analytics.view',
      'reports.manage',
    ],
  },
  {
    key: 'content-manager',
    name: 'Content Manager',
    description: 'Pages, blog, FAQs, menus, homepage and contact messages.',
    permissions: [
      'dashboard.view',
      'games.view',
      'collections.manage',
      'media.manage',
      'pages.manage',
      'blog.manage',
      'faqs.manage',
      'navigation.manage',
      'homepage.manage',
      'contact.manage',
    ],
  },
  {
    key: 'seo-manager',
    name: 'SEO Manager',
    description: 'SEO settings, redirects, categories and tags.',
    permissions: [
      'dashboard.view',
      'games.view',
      'categories.manage',
      'tags.manage',
      'seo.manage',
      'redirects.manage',
      'analytics.view',
    ],
  },
  {
    key: 'advertising-manager',
    name: 'Advertising Manager',
    description: 'Ad providers, placements and ad reports.',
    permissions: [
      'dashboard.view',
      'games.view',
      'media.manage',
      'ads.view',
      'ads.manage',
      'analytics.view',
    ],
  },
  {
    key: 'submission-reviewer',
    name: 'Submission Reviewer',
    description: 'Reviews developer submissions and turns approved ones into games.',
    permissions: [
      'dashboard.view',
      'games.view',
      'games.create',
      'games.preview',
      'submissions.view',
      'submissions.review',
    ],
  },
  {
    key: 'analytics-viewer',
    name: 'Analytics Viewer',
    description: 'Reads analytics and ad reports.',
    permissions: ['dashboard.view', 'games.view', 'ads.view', 'analytics.view'],
  },
] as const satisfies readonly SystemRoleDefinition[];

/** The permissions a built-in role starts with. */
export function defaultPermissionsOf(role: {
  permissions: 'all' | readonly PermissionKey[];
}): readonly PermissionKey[] {
  return role.permissions === 'all' ? PERMISSION_KEYS : role.permissions;
}
