/**
 * Contracts of the admin blog post routes, `/v1/admin/blog/posts…` (kyp/backend/api-design.md, blogs;
 * P4-BE-08). A post follows the CMS page model (draft, revisions, publish, unpublish) and adds an excerpt, a
 * featured image, an author, a category, tags and a manual related-posts list. The reading time and the
 * table of contents are calculated on save. The public shapes are in public-blog.schemas.ts.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { ContentStatusSchema } from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { ContentAdminSchema, ContentJsonSchema } from '../content/content-revisions.schemas.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';
import { isReservedBlogPostSlug } from '../routes/public-paths.js';

/** The most tags and related posts one post holds. */
export const BLOG_POST_MAX_TAGS = 20;
export const BLOG_POST_MAX_RELATED = 6;
/** The longest rich text a post holds, before cleaning. */
export const BLOG_POST_CONTENT_HTML_MAX_LENGTH = 200_000;

const TitleSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(160, 'Use at most 160 characters.');
const ExcerptSchema = z.string().trim().max(500, 'Use at most 500 characters.');
const ContentHtmlSchema = z
  .string()
  .max(BLOG_POST_CONTENT_HTML_MAX_LENGTH, 'The post is too long. Split it into several posts.');

/** A post lives at `/blog/{slug}`, so it may not take `/blog/category` or `/blog/page`. */
export const BlogPostSlugSchema = SlugSchema.refine((slug) => !isReservedBlogPostSlug(slug), {
  message: 'The blog uses this address itself. Choose another slug.',
});

const UniqueIdsSchema = (max: number, what: string) =>
  z
    .array(IdSchema)
    .max(max, `Choose at most ${String(max)} ${what}.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Each one may appear once.');

/** One entry of the table of contents: an `h2`–`h4` heading and its anchor (`headingsOf`). */
export const TableOfContentsEntrySchema = z.object({
  level: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  text: z.string(),
  anchor: z.string(),
});

export const BlogPostReferenceSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  title: z.string(),
  status: ContentStatusSchema,
});

export const AdminBlogPostSummarySchema = z.object({
  id: IdSchema,
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  status: ContentStatusSchema,
  isIndexable: z.boolean(),
  featuredMediaId: IdSchema.nullable(),
  featured: MediaAssetSummarySchema.nullable(),
  author: z.object({ id: IdSchema, name: z.string() }).nullable(),
  category: z.object({ id: IdSchema, slug: z.string(), name: z.string() }).nullable(),
  readingTimeMinutes: z.number().int().min(1),
  /** When it was first published; kept when it is unpublished. */
  publishedAt: z.iso.datetime().nullable(),
  scheduledPublishAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** When it was moved to the bin; `null` for a post that is not in the bin (P8-BE-15). */
  deletedAt: z.iso.datetime().nullable(),
  /** The admin who saved the latest revision. */
  updatedBy: ContentAdminSchema.nullable(),
});

/** One post with its content, as the editor loads it. */
export const AdminBlogPostSchema = AdminBlogPostSummarySchema.extend({
  contentJson: z.record(z.string(), z.unknown()).nullable(),
  contentHtml: z.string(),
  tableOfContents: z.array(TableOfContentsEntrySchema),
  tags: z.array(z.object({ id: IdSchema, slug: z.string(), name: z.string() })),
  /** The manual related-posts list, in order, whatever their status. */
  relatedPosts: z.array(BlogPostReferenceSchema),
  revisionNumber: z.number().int().min(1),
});

export const BLOG_POST_SORT_FIELDS = ['title', 'createdAt', 'updatedAt', 'publishedAt'] as const;

export const ListBlogPostsQuerySchema = PaginationQuerySchema.extend({
  /** Part of the title or slug. */
  q: z.string().trim().min(1).max(100).optional(),
  status: ContentStatusSchema.optional(),
  blogCategoryId: IdSchema.optional(),
  blogTagId: IdSchema.optional(),
  authorId: IdSchema.optional(),
  /** `exclude` (default): posts not in the bin. `only`: the bin, newest moved first by `-updatedAt`. */
  deleted: z.enum(['exclude', 'only']).default('exclude'),
  sort: z.enum(sortValues(BLOG_POST_SORT_FIELDS)).default('-updatedAt'),
});

export const BlogPostParamsSchema = z.object({ postId: IdSchema });
export const BlogPostRevisionParamsSchema = z.object({ postId: IdSchema, revisionId: IdSchema });

/** `POST /v1/admin/blog/posts`: a new post is always a draft. */
export const CreateBlogPostBodySchema = z.strictObject({
  title: TitleSchema,
  /** Left out: made from the title. */
  slug: BlogPostSlugSchema.optional(),
  excerpt: ExcerptSchema.default(''),
  contentJson: ContentJsonSchema.nullable().default(null),
  contentHtml: ContentHtmlSchema.default(''),
  featuredMediaId: IdSchema.nullable().default(null),
  authorId: IdSchema.nullable().default(null),
  blogCategoryId: IdSchema.nullable().default(null),
  tagIds: UniqueIdsSchema(BLOG_POST_MAX_TAGS, 'tags').default([]),
  relatedPostIds: UniqueIdsSchema(BLOG_POST_MAX_RELATED, 'related posts').default([]),
  isIndexable: z.boolean().default(true),
});

/** `PATCH /v1/admin/blog/posts/{postId}`: the status changes only through publish and unpublish. */
export const UpdateBlogPostBodySchema = z
  .strictObject({
    title: TitleSchema.optional(),
    slug: BlogPostSlugSchema.optional(),
    excerpt: ExcerptSchema.optional(),
    contentJson: ContentJsonSchema.nullable().optional(),
    contentHtml: ContentHtmlSchema.optional(),
    featuredMediaId: IdSchema.nullable().optional(),
    authorId: IdSchema.nullable().optional(),
    blogCategoryId: IdSchema.nullable().optional(),
    tagIds: UniqueIdsSchema(BLOG_POST_MAX_TAGS, 'tags').optional(),
    relatedPostIds: UniqueIdsSchema(BLOG_POST_MAX_RELATED, 'related posts').optional(),
    isIndexable: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

export type TableOfContentsEntry = z.infer<typeof TableOfContentsEntrySchema>;
export type BlogPostReference = z.infer<typeof BlogPostReferenceSchema>;
export type AdminBlogPostSummary = z.infer<typeof AdminBlogPostSummarySchema>;
export type AdminBlogPost = z.infer<typeof AdminBlogPostSchema>;
export type ListBlogPostsQuery = z.infer<typeof ListBlogPostsQuerySchema>;
export type CreateBlogPostBody = z.infer<typeof CreateBlogPostBodySchema>;
export type UpdateBlogPostBody = z.infer<typeof UpdateBlogPostBodySchema>;
