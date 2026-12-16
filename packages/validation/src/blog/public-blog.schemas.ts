/**
 * The public blog resources (kyp/backend/api-design.md, blogs; P4-BE-08): published posts, one post, the
 * categories and one category. Drafts, scheduled, unpublished and deleted posts never appear; the draft
 * preview is `GET /v1/preview/blog/posts/{postId}`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugParamsSchema, SlugSchema } from '../common/slug.js';
import { ContentStatusSchema } from '../common/statuses.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';
import { TableOfContentsEntrySchema } from './blog.schemas.js';

const NamedLinkSchema = z.object({ slug: z.string(), name: z.string() });

/** A post card on a list. */
export const PublicBlogPostListItemSchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  /** The widest ready variant of the featured image, or `null`. */
  featuredImageUrl: z.url().nullable(),
  featuredImageAltText: z.string(),
  author: NamedLinkSchema.nullable(),
  category: NamedLinkSchema.nullable(),
  readingTimeMinutes: z.number().int().min(1),
  publishedAt: z.iso.datetime(),
});

/** One post page. */
export const PublicBlogPostSchema = PublicBlogPostListItemSchema.extend({
  /** Cleaned on save; the website cleans it again and gives the headings their anchors. */
  contentHtml: z.string(),
  tableOfContents: z.array(TableOfContentsEntrySchema),
  author: NamedLinkSchema.extend({ bio: z.string(), avatarUrl: z.url().nullable() }).nullable(),
  tags: z.array(NamedLinkSchema),
  /** The manual list's published posts, else the newest of the same category; at most three. */
  relatedPosts: z.array(PublicBlogPostListItemSchema),
  isIndexable: z.boolean(),
  updatedAt: z.iso.datetime(),
  seo: PublicSeoSchema,
});

/** `GET /v1/blog/posts`: newest first; `category` and `tag` are slugs. */
export const ListPublicBlogPostsQuerySchema = PaginationQuerySchema.extend({
  category: SlugSchema.optional(),
  tag: SlugSchema.optional(),
});

export const PublicBlogCategorySchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  /** Published posts in the category. */
  postsCount: z.number().int().min(0),
});

export const PublicBlogPostParamsSchema = SlugParamsSchema;
export const PublicBlogCategoryParamsSchema = SlugParamsSchema;

/**
 * `GET /v1/preview/blog/posts/{postId}?token=`: the post as it is now, whatever its status, for the
 * website's preview mode (P4-BE-07). Never cached.
 */
export const PreviewBlogPostSchema = PublicBlogPostSchema.extend({
  status: ContentStatusSchema,
  publishedAt: z.iso.datetime().nullable(),
});

export const PreviewBlogPostParamsSchema = z.object({ postId: IdSchema });

export type PublicBlogPostListItem = z.infer<typeof PublicBlogPostListItemSchema>;
export type PublicBlogPost = z.infer<typeof PublicBlogPostSchema>;
export type ListPublicBlogPostsQuery = z.infer<typeof ListPublicBlogPostsQuerySchema>;
export type PublicBlogCategory = z.infer<typeof PublicBlogCategorySchema>;
export type PreviewBlogPost = z.infer<typeof PreviewBlogPostSchema>;
