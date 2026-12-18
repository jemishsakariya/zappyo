/**
 * Contracts of the admin CMS page routes, `/v1/admin/pages…` (kyp/backend/api-design.md, pages; P4-BE-06). A
 * CMS page is a page of the website at `/{slug}` (About, the policies…) with rich-text content. Every save
 * keeps a revision, and an older revision can be restored. The public shape is in public-page.schemas.ts.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { ContentStatusSchema } from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import {
  CONTENT_JSON_MAX_LENGTH,
  ContentActionBodySchema,
  ContentAdminSchema,
  ContentJsonSchema,
  ContentRevisionSchema,
  ContentRevisionSummarySchema,
  ListContentRevisionsQuerySchema,
} from '../content/content-revisions.schemas.js';
import { ScheduleContentBodySchema } from '../content/content-schedule.schemas.js';
import { isReservedSlug } from '../routes/public-paths.js';

/** The longest stored editor document, in characters of JSON. */
export const PAGE_CONTENT_JSON_MAX_LENGTH = CONTENT_JSON_MAX_LENGTH;
/** The longest rich text a page holds, before cleaning. */
export const PAGE_CONTENT_HTML_MAX_LENGTH = 200_000;

const PageTitleSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(120, 'Use at most 120 characters.');

/** A page lives at `/{slug}`, so it may not take a path the website uses itself (`games`, `blog`, `api`…). */
export const PageSlugSchema = SlugSchema.refine((slug) => !isReservedSlug(slug), {
  message: 'The website uses this address itself. Choose another slug.',
});

/** Rich text, cleaned by the server's sanitiser (P2-BE-08) before it is stored. */
const PageContentHtmlSchema = z
  .string()
  .max(PAGE_CONTENT_HTML_MAX_LENGTH, 'The page is too long. Split it into several pages.');

/** Who saved something, as the lists show it. `null` once that admin is gone. */
export const PageAdminSchema = ContentAdminSchema;

/** The editor's document (`ContentJsonSchema`). */
export const PageContentJsonSchema = ContentJsonSchema;

export const AdminPageSummarySchema = z.object({
  id: IdSchema,
  slug: z.string(),
  title: z.string(),
  status: ContentStatusSchema,
  /** The page layout; only `default` exists today. */
  templateKey: z.string(),
  /** The header and footer menus may list the page (P4-BE-11 reads these). */
  showInHeader: z.boolean(),
  showInFooter: z.boolean(),
  /** A starter text that a lawyer has not checked yet (P4-BE-12); publishing asks for confirmation. */
  needsLegalReview: z.boolean(),
  isIndexable: z.boolean(),
  /** When it was first published; kept when it is unpublished. */
  publishedAt: z.iso.datetime().nullable(),
  scheduledPublishAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** When it was moved to the bin; `null` for a page that is not in the bin (P8-BE-15). */
  deletedAt: z.iso.datetime().nullable(),
  /** The admin who saved the latest revision. */
  updatedBy: PageAdminSchema.nullable(),
});

/** One page with its content, as the editor loads it. */
export const AdminPageSchema = AdminPageSummarySchema.extend({
  contentJson: z.record(z.string(), z.unknown()).nullable(),
  contentHtml: z.string(),
  /** The number of the latest revision. */
  revisionNumber: z.number().int().min(1),
});

export const PAGE_SORT_FIELDS = ['title', 'createdAt', 'updatedAt'] as const;

export const ListPagesQuerySchema = PaginationQuerySchema.extend({
  /** Part of the title or slug. */
  q: z.string().trim().min(1).max(100).optional(),
  status: ContentStatusSchema.optional(),
  /** `exclude` (default): pages not in the bin. `only`: the bin, newest moved first by `-updatedAt`. */
  deleted: z.enum(['exclude', 'only']).default('exclude'),
  sort: z.enum(sortValues(PAGE_SORT_FIELDS)).default('-updatedAt'),
});

export const PageParamsSchema = z.object({ pageId: IdSchema });
export const PageRevisionParamsSchema = z.object({ pageId: IdSchema, revisionId: IdSchema });

/** `POST /v1/admin/pages`: a new page is always a draft. */
export const CreatePageBodySchema = z.strictObject({
  title: PageTitleSchema,
  /** Left out: made from the title. */
  slug: PageSlugSchema.optional(),
  contentJson: PageContentJsonSchema.nullable().default(null),
  contentHtml: PageContentHtmlSchema.default(''),
  showInHeader: z.boolean().default(false),
  showInFooter: z.boolean().default(false),
  isIndexable: z.boolean().default(true),
});

/** `PATCH /v1/admin/pages/{pageId}`: the status changes only through publish and unpublish. */
export const UpdatePageBodySchema = z
  .strictObject({
    title: PageTitleSchema.optional(),
    slug: PageSlugSchema.optional(),
    contentJson: PageContentJsonSchema.nullable().optional(),
    contentHtml: PageContentHtmlSchema.optional(),
    showInHeader: z.boolean().optional(),
    showInFooter: z.boolean().optional(),
    /** Only `false`: an admin clears the mark once the text was checked. */
    needsLegalReview: z.literal(false).optional(),
    isIndexable: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `POST …/publish`. A page still marked for legal review needs `confirmLegalReviewPending: true`. */
export const PublishPageBodySchema = z.strictObject({
  updatedAt: LoadedUpdatedAtSchema,
  confirmLegalReviewPending: z.boolean().default(false),
});

/** `POST …/schedule`: a page still marked for legal review is scheduled only with the confirmation. */
export const SchedulePageBodySchema = ScheduleContentBodySchema.extend({
  confirmLegalReviewPending: z.boolean().default(false),
});

/** `POST …/unpublish` and `POST …/revisions/{revisionId}/restore`. */
export const PageActionBodySchema = ContentActionBodySchema;
export const PageRevisionSummarySchema = ContentRevisionSummarySchema;
export const PageRevisionSchema = ContentRevisionSchema;
export const ListPageRevisionsQuerySchema = ListContentRevisionsQuerySchema;

export type PageAdmin = z.infer<typeof PageAdminSchema>;
export type AdminPageSummary = z.infer<typeof AdminPageSummarySchema>;
export type AdminPage = z.infer<typeof AdminPageSchema>;
export type ListPagesQuery = z.infer<typeof ListPagesQuerySchema>;
export type CreatePageBody = z.infer<typeof CreatePageBodySchema>;
export type UpdatePageBody = z.infer<typeof UpdatePageBodySchema>;
export type PublishPageBody = z.infer<typeof PublishPageBodySchema>;
export type SchedulePageBody = z.infer<typeof SchedulePageBodySchema>;
export type PageActionBody = z.infer<typeof PageActionBodySchema>;
export type PageRevisionSummary = z.infer<typeof PageRevisionSummarySchema>;
export type PageRevision = z.infer<typeof PageRevisionSchema>;
export type ListPageRevisionsQuery = z.infer<typeof ListPageRevisionsQuerySchema>;
