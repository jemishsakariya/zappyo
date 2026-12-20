/**
 * The audit log (kyp/backend/security.md section 8): the actions the API records, and the read routes
 * `GET /v1/admin/audit-logs` and `GET /v1/admin/audit-logs/{auditLogId}` (P7-BE-09, `audit-logs.view`).
 * The log is append-only (decision 0030 section 7): there is no route that changes or deletes an entry.
 * Entries never show the IP address (only a salted hash is stored, and it is not returned).
 */
import { z } from 'zod';

import { checkDateRange } from '../common/date-range.js';
import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';

/** Every action the audit log knows, grouped by area. Add new ones here before the API records them. */
export const AUDIT_ACTIONS = [
  'auth.login.succeeded',
  'auth.login.failed',
  'auth.two_factor.failed',
  'auth.two_factor.enrolled',
  'auth.two_factor.disabled',
  'auth.recovery_codes.regenerated',
  'auth.account.locked',
  'auth.logout',
  'auth.session.ended',
  'auth.session.others_ended',
  'auth.profile.updated',
  'auth.password.reset_requested',
  'auth.password.reset',
  'auth.password.changed',
  'auth.password.change_failed',
  'auth.invite.accepted',
  'admin_users.invited',
  'admin_users.updated',
  'admin_users.disabled',
  'admin_users.enabled',
  'admin_users.two_factor_reset',
  'admin_users.invite_resent',
  'admin_users.sessions_ended',
  'admin_users.password_reset_sent',
  'roles.created',
  'roles.updated',
  'roles.deleted',
  'settings.updated',
  'categories.created',
  'categories.updated',
  'categories.reordered',
  'categories.merged',
  'categories.deleted',
  'tags.created',
  'tags.updated',
  'tags.merged',
  'tags.deleted',
  'collections.created',
  'collections.updated',
  'collections.games_replaced',
  'collections.deleted',
  'homepage.section_created',
  'homepage.section_updated',
  'homepage.sections_reordered',
  'homepage.section_games_replaced',
  'homepage.section_deleted',
  'games.created',
  'games.updated',
  'games.deleted',
  'games.restored',
  'games.deleted_forever',
  'games.duplicated',
  'games.reordered',
  'games.media_updated',
  'games.runtime_config_updated',
  'games.submitted_for_review',
  'games.published',
  'games.scheduled',
  'games.schedule_cancelled',
  'games.unpublished',
  'games.archived',
  'games.disabled',
  'games.enabled',
  'games.external_source_updated',
  'games.external_check_changed',
  'game_builds.uploaded',
  'game_builds.updated',
  'game_builds.retried',
  'game_builds.cancelled',
  'game_builds.activated',
  'game_builds.preview_issued',
  'game_builds.deleted',
  'media.uploaded',
  'media.updated',
  'media.deleted',
  'seo.metadata_saved',
  'redirects.created',
  'redirects.updated',
  'redirects.deleted',
  'pages.created',
  'pages.updated',
  'pages.published',
  'pages.unpublished',
  'pages.scheduled',
  'pages.revision_restored',
  'pages.deleted',
  'pages.restored',
  'pages.preview_issued',
  'blog_categories.created',
  'blog_categories.updated',
  'blog_categories.deleted',
  'blog_tags.created',
  'blog_tags.updated',
  'blog_tags.deleted',
  'blog_authors.created',
  'blog_authors.updated',
  'blog_authors.deleted',
  'blog_posts.created',
  'blog_posts.updated',
  'blog_posts.published',
  'blog_posts.unpublished',
  'blog_posts.scheduled',
  'blog_posts.revision_restored',
  'blog_posts.deleted',
  'blog_posts.restored',
  'blog_posts.preview_issued',
  'faq_groups.created',
  'faq_groups.updated',
  'faq_groups.deleted',
  'faqs.created',
  'faqs.updated',
  'faqs.deleted',
  'faqs.reordered',
  'navigation.menu_created',
  'navigation.menu_updated',
  'navigation.menu_deleted',
  'navigation.items_replaced',
  'ads.switched_off',
  'ads.switched_on',
  'ads.settings_updated',
  'ads.consent_updated',
  'ads.txt_updated',
  'ads.provider_updated',
  'ads.provider_checked',
  'ads.placement_created',
  'ads.placement_updated',
  'ads.placement_deleted',
  'ads.unit_created',
  'ads.unit_updated',
  'ads.unit_deleted',
  'ads.campaign_created',
  'ads.campaign_updated',
  'ads.campaign_deleted',
  'games.ads_updated',
  'developers.updated',
  'submissions.file_downloaded',
  'submissions.preview_issued',
  'submissions.changes_requested',
  'submissions.approved',
  'submissions.rejected',
  'submissions.converted',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const AuditActionSchema = z.enum(AUDIT_ACTIONS);

/** An entity type as the API records it (`game`, `game_build`, `settings`, …): snake_case. */
export const AuditEntityTypeSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use an entity type such as game or game_build.');

// ── Reading ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * `GET /v1/admin/audit-logs`: newest first, paged like every admin list. Every filter is optional; `from` and
 * `to` are calendar dates (UTC), both included, and follow the report range rule when both are given.
 */
export const ListAuditLogsQuerySchema = PaginationQuerySchema.extend({
  adminUserId: IdSchema.optional(),
  action: AuditActionSchema.optional(),
  entityType: AuditEntityTypeSchema.optional(),
  /** An entity's id as stored (usually a UUID; a settings group's key for `settings`). */
  entityId: z.string().trim().min(1).max(100).optional(),
  from: CalendarDateSchema.optional(),
  to: CalendarDateSchema.optional(),
}).superRefine((query, context) => {
  if (query.from !== undefined && query.to !== undefined) {
    checkDateRange({ from: query.from, to: query.to }, context);
  }
});

export const AuditLogParamsSchema = z.object({ auditLogId: IdSchema });

/** The admin who acted, `null` for the system or a failed sign-in with an unknown email. */
export const AuditAdminSchema = z.object({
  id: IdSchema,
  displayName: z.string(),
  email: z.string(),
});

/**
 * One row of the list. `action` is a plain string: an entry keeps the action it was written with, even one
 * this list no longer names.
 */
export const AuditLogListItemSchema = z.object({
  id: IdSchema,
  createdAt: z.iso.datetime(),
  admin: AuditAdminSchema.nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  summary: z.string(),
});

/**
 * One entry with everything stored except the IP hash. `before` and `after` are `details.before` and
 * `details.after` when the entry has them; `details` holds the other facts (a reason, changed secret
 * names). Secret values were removed when the entry was written (`[removed]`).
 */
export const AuditLogEntrySchema = AuditLogListItemSchema.extend({
  before: z.json().nullable(),
  after: z.json().nullable(),
  details: z.record(z.string(), z.json()).nullable(),
  userAgent: z.string().nullable(),
  requestId: z.string().nullable(),
});

export type ListAuditLogsQuery = z.infer<typeof ListAuditLogsQuerySchema>;
export type AuditAdmin = z.infer<typeof AuditAdminSchema>;
export type AuditLogListItem = z.infer<typeof AuditLogListItemSchema>;
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;
