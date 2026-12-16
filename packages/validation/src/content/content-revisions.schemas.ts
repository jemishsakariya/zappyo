/**
 * Shapes shared by the CMS page and blog post editors (P4-BE-06, P4-BE-08): who saved, the revision history,
 * the editor's document, and the body of the publish, unpublish and restore actions.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { LoadedUpdatedAtSchema } from '../common/updates.js';

/** The longest stored editor document, in characters of JSON. */
export const CONTENT_JSON_MAX_LENGTH = 400_000;

/**
 * The editor's own document, kept so the item can be edited again without loss. The website never reads it:
 * it shows the cleaned HTML only.
 */
export const ContentJsonSchema = z
  .record(z.string(), z.unknown())
  .refine((document) => JSON.stringify(document).length <= CONTENT_JSON_MAX_LENGTH, {
    message: 'The text is too long. Split it into several parts.',
  });

/** Who saved something, as the lists show it. `null` once that admin is gone. */
export const ContentAdminSchema = z.object({ id: IdSchema, displayName: z.string() });

/** One saved version, as the history lists it. */
export const ContentRevisionSummarySchema = z.object({
  id: IdSchema,
  revisionNumber: z.number().int().min(1),
  title: z.string(),
  createdAt: z.iso.datetime(),
  createdBy: ContentAdminSchema.nullable(),
});

/** One saved version with its content, to view it or compare it with the current one. */
export const ContentRevisionSchema = ContentRevisionSummarySchema.extend({
  contentJson: z.record(z.string(), z.unknown()).nullable(),
  contentHtml: z.string(),
});

/** Newest first. */
export const ListContentRevisionsQuerySchema = PaginationQuerySchema;

/** `POST …/unpublish` and `POST …/revisions/{revisionId}/restore`. */
export const ContentActionBodySchema = z.strictObject({ updatedAt: LoadedUpdatedAtSchema });

export type ContentAdmin = z.infer<typeof ContentAdminSchema>;
export type ContentRevisionSummary = z.infer<typeof ContentRevisionSummarySchema>;
export type ContentRevision = z.infer<typeof ContentRevisionSchema>;
export type ListContentRevisionsQuery = z.infer<typeof ListContentRevisionsQuerySchema>;
export type ContentActionBody = z.infer<typeof ContentActionBodySchema>;
