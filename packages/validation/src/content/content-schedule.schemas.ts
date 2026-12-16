/**
 * Scheduled publishing of CMS pages and blog posts (P4-BE-09; kyp/backend/api-design.md, pages and blogs).
 * An admin sets a time with `POST …/schedule`; the worker's `publish-scheduled-content` job asks the API every
 * minute to publish what is due, through the internal routes below (decision BE-0010).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { LoadedUpdatedAtSchema } from '../common/updates.js';

/** `POST /v1/admin/blog/posts/{postId}/schedule`; pages add the legal-review confirmation. */
export const ScheduleContentBodySchema = z.strictObject({
  updatedAt: LoadedUpdatedAtSchema,
  /** When to publish; must be in the future. */
  publishAt: z.iso.datetime(),
});

/** Not public API: the worker publishes the due pages and posts through these. */
export const INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH = '/internal/pages/publish-scheduled';
export const INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH = '/internal/blog/posts/publish-scheduled';

export const ScheduledContentPublishResultSchema = z.object({
  /** The pages or posts now published. */
  published: z.array(IdSchema),
});

export type ScheduleContentBody = z.infer<typeof ScheduleContentBodySchema>;
export type ScheduledContentPublishResult = z.infer<typeof ScheduledContentPublishResultSchema>;
