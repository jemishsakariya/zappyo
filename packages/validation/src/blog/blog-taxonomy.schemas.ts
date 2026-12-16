/**
 * Contracts of the admin blog category, tag and author routes (kyp/backend/api-design.md, blogs; P4-BE-08).
 * Small lists, read and edited by `blog.manage`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';

const NameSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(80, 'Use at most 80 characters.');
const DescriptionSchema = z.string().trim().max(1_000, 'Use at most 1,000 characters.');

/** `?q=` (part of the name or slug), paged, by name. */
export const ListBlogTaxonomyQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
});

// Categories ------------------------------------------------------------------------------------------------

export const AdminBlogCategorySchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  /** Lower first on the website. */
  sortOrder: z.number().int(),
  /** Posts in the category that are not deleted, published or not. */
  postsCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const BlogCategoryParamsSchema = z.object({ blogCategoryId: IdSchema });

export const CreateBlogCategoryBodySchema = z.strictObject({
  name: NameSchema,
  /** Left out: made from the name. */
  slug: SlugSchema.optional(),
  description: DescriptionSchema.default(''),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
});

export const UpdateBlogCategoryBodySchema = z
  .strictObject({
    name: NameSchema.optional(),
    slug: SlugSchema.optional(),
    description: DescriptionSchema.optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

// Tags ------------------------------------------------------------------------------------------------------

export const AdminBlogTagSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  postsCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const BlogTagParamsSchema = z.object({ blogTagId: IdSchema });

export const CreateBlogTagBodySchema = z.strictObject({
  name: NameSchema,
  slug: SlugSchema.optional(),
});

export const UpdateBlogTagBodySchema = z
  .strictObject({
    name: NameSchema.optional(),
    slug: SlugSchema.optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

// Authors ---------------------------------------------------------------------------------------------------

export const AdminBlogAuthorSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  bio: z.string(),
  avatarMediaId: IdSchema.nullable(),
  avatar: MediaAssetSummarySchema.nullable(),
  /** The admin who writes as this author, if any. */
  adminUserId: IdSchema.nullable(),
  postsCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const BlogAuthorParamsSchema = z.object({ authorId: IdSchema });

export const CreateBlogAuthorBodySchema = z.strictObject({
  name: NameSchema,
  slug: SlugSchema.optional(),
  bio: DescriptionSchema.default(''),
  avatarMediaId: IdSchema.nullable().default(null),
  adminUserId: IdSchema.nullable().default(null),
});

export const UpdateBlogAuthorBodySchema = z
  .strictObject({
    name: NameSchema.optional(),
    slug: SlugSchema.optional(),
    bio: DescriptionSchema.optional(),
    avatarMediaId: IdSchema.nullable().optional(),
    adminUserId: IdSchema.nullable().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

export type ListBlogTaxonomyQuery = z.infer<typeof ListBlogTaxonomyQuerySchema>;
export type AdminBlogCategory = z.infer<typeof AdminBlogCategorySchema>;
export type CreateBlogCategoryBody = z.infer<typeof CreateBlogCategoryBodySchema>;
export type UpdateBlogCategoryBody = z.infer<typeof UpdateBlogCategoryBodySchema>;
export type AdminBlogTag = z.infer<typeof AdminBlogTagSchema>;
export type CreateBlogTagBody = z.infer<typeof CreateBlogTagBodySchema>;
export type UpdateBlogTagBody = z.infer<typeof UpdateBlogTagBodySchema>;
export type AdminBlogAuthor = z.infer<typeof AdminBlogAuthorSchema>;
export type CreateBlogAuthorBody = z.infer<typeof CreateBlogAuthorBodySchema>;
export type UpdateBlogAuthorBody = z.infer<typeof UpdateBlogAuthorBodySchema>;
