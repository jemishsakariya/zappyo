import type { ContentStatus } from '@zappyo/validation';

/*
 * The status actions of a CMS page or blog post (P4-AD-09, P4-AD-12). The status changes only through
 * them (publish, schedule, unpublish), never through the editor's form.
 */

/** A status action of the page or post editor. */
export type ContentAction = 'publish' | 'schedule' | 'unpublish';

/** The actions each status offers: what the API allows (kyp/backend/api-design.md, pages and blogs). */
export function offeredContentActions(status: ContentStatus): ContentAction[] {
  switch (status) {
    case 'DRAFT':
    case 'UNPUBLISHED':
      return ['publish', 'schedule'];
    case 'SCHEDULED':
      return ['publish', 'schedule', 'unpublish'];
    case 'PUBLISHED':
      return ['unpublish'];
  }
}

/** The button of an action: a scheduled item is published now, or its time changes. */
export function contentActionLabel(action: ContentAction, status: ContentStatus): string {
  if (action === 'publish') {
    return status === 'SCHEDULED' ? 'Publish now' : 'Publish';
  }
  if (action === 'schedule') {
    return status === 'SCHEDULED' ? 'Change time…' : 'Schedule…';
  }
  return 'Unpublish';
}
