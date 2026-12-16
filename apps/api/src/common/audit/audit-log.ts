/**
 * Writing the audit log (kyp/backend/security.md section 8).
 *
 * `audit.record(entry, transaction)` inserts one row. Pass the transaction of the change, so the change and
 * its entry are saved or undone together. Without a transaction the row is written on its own: only for
 * events that change nothing else, such as a failed sign-in. There is no code that updates or deletes
 * audit rows.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import type { IpHasher } from '../crypto/index.js';
import type { RequestContext } from '../http/request-context.js';
import { removeSecrets, type JsonObject } from './remove-secrets.js';

/** Every action the audit log knows. Add new ones here, grouped by area. */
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

export interface AuditEntry {
  /** The admin who acted; `null` for the system or an unknown person. */
  adminUserId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string | null;
  /** One short sentence for the audit list. No secrets or personal data. */
  summary: string;
  /** Before/after values and other facts. Secret-named keys are replaced at any depth. */
  details?: Record<string, unknown>;
  /** Left out for work the system does on its own. */
  context?: RequestContext;
}

export interface AuditLog {
  record(entry: AuditEntry, transaction?: Transaction): Promise<void>;
}

const USER_AGENT_MAX_LENGTH = 512;

export interface AuditLogDependencies {
  database: DatabaseClient;
  hashIp: IpHasher;
}

export function createAuditLog({ database, hashIp }: AuditLogDependencies): AuditLog {
  return {
    async record(
      { adminUserId, action, entityType, entityId, summary, details, context },
      transaction,
    ) {
      await (transaction ?? database).auditLog.create({
        data: {
          adminUserId,
          action,
          entityType,
          entityId,
          summary,
          ...(details === undefined ? {} : { details: detailsJson(details) }),
          ipHash: context === undefined ? null : hashIp(context.ip),
          userAgent: context?.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
          requestId: context?.requestId ?? null,
        },
      });
    },
  };
}

function detailsJson(details: Record<string, unknown>): JsonObject {
  const json = removeSecrets(details);
  return typeof json === 'object' && json !== null && !Array.isArray(json) ? json : {};
}
