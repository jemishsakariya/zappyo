import {
  AUDIT_ACTIONS,
  ListAuditLogsQuerySchema,
  PaginationQuerySchema,
  type DateRange,
  type ListAuditLogsQuery,
} from '@zappyo/validation';
import type { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';

/*
 * The audit log's URL and labels (P7-AD-06). The list route's filters live in the URL beside the dates
 * (`?from&to`, kept by the date-range picker), so a link opens the same entries.
 */

const listFields = ListAuditLogsQuerySchema.shape;

/** Page, admin, action, entity type and entity id; the dates are read by `useUrlDateRange`. */
export const AuditLogUrlSchema = PaginationQuerySchema.extend({
  adminUserId: listFields.adminUserId,
  action: listFields.action,
  entityType: listFields.entityType,
  entityId: listFields.entityId,
});
export type AuditLogUrl = z.output<typeof AuditLogUrlSchema>;

/** The list route's query: the URL's filters and the chosen dates. */
export function auditListQuery(params: AuditLogUrl, range: DateRange): ListAuditLogsQuery {
  return { ...params, from: range.from, to: range.to };
}

/** "Games: published" for `games.published`; "Auth: login failed" for `auth.login.failed`. */
export function actionLabel(action: string): string {
  const [area = action, ...rest] = action.split('.');
  const areaText = area.replaceAll('_', ' ');
  const areaLabel = areaText.charAt(0).toUpperCase() + areaText.slice(1);
  if (rest.length === 0) {
    return areaLabel;
  }
  return `${areaLabel}: ${rest.join(' ').replaceAll('_', ' ')}`;
}

/** The entity types the API records (`entityType` of each `audit.record` call), with their names. */
export const AUDIT_ENTITY_TYPES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'ad_campaign', label: 'Ad campaign' },
  { value: 'ad_placement', label: 'Ad placement' },
  { value: 'ad_provider', label: 'Ad provider' },
  { value: 'ad_unit', label: 'Ad unit' },
  { value: 'admin_session', label: 'Admin session' },
  { value: 'admin_user', label: 'Admin user' },
  { value: 'blog_author', label: 'Blog author' },
  { value: 'blog_category', label: 'Blog category' },
  { value: 'blog_post', label: 'Blog post' },
  { value: 'blog_tag', label: 'Blog tag' },
  { value: 'category', label: 'Category' },
  { value: 'collection', label: 'Collection' },
  { value: 'content_page', label: 'Page' },
  { value: 'developer', label: 'Developer' },
  { value: 'faq', label: 'FAQ' },
  { value: 'faq_group', label: 'FAQ group' },
  { value: 'game', label: 'Game' },
  { value: 'game_build', label: 'Game build' },
  { value: 'game_submission', label: 'Submission' },
  { value: 'homepage_section', label: 'Homepage section' },
  { value: 'media_asset', label: 'Media' },
  { value: 'navigation_menu', label: 'Navigation menu' },
  { value: 'role', label: 'Role' },
  { value: 'settings', label: 'Settings group' },
  { value: 'tag', label: 'Tag' },
  { value: 'url_redirect', label: 'Redirect' },
];

/** "Game build" for `game_build`; an entity type not in the list is shown with spaces. */
export function entityTypeLabel(entityType: string): string {
  const known = AUDIT_ENTITY_TYPES.find((type) => type.value === entityType);
  if (known !== undefined) {
    return known.label;
  }
  const text = entityType.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const AUDIT_ACTION_FILTER: DataTableFilter = {
  key: 'action',
  label: 'Action',
  options: AUDIT_ACTIONS.map((action) => ({ value: action, label: actionLabel(action) })),
};

export const AUDIT_ENTITY_FILTER: DataTableFilter = {
  key: 'entityType',
  label: 'Entity',
  options: AUDIT_ENTITY_TYPES,
};
