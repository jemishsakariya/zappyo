/**
 * The public tag resources, `GET /v1/tags` and `GET /v1/tags/{slug}` (kyp/backend/api-design.md, tags;
 * decision BE-0014). Only visible tags appear; `gamesCount` counts the games the public sees.
 */
import { z } from 'zod';

import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugParamsSchema, SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';

export const PublicTagSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  /** `false`: the tag page asks search engines not to index it. */
  isIndexable: z.boolean(),
  /** Public games with the tag; with `?category=`, those in that category. */
  gamesCount: z.number().int().min(0),
});

/** `GET /v1/tags/{slug}`: the tag page, with its SEO values. */
export const PublicTagPageSchema = PublicTagSchema.extend({
  /**
   * The page's final SEO values (P4-BE-02). An answer saved before this field existed (the website's data
   * cache) reads as `null`, and the website falls back to its own defaults.
   */
  seo: PublicSeoSchema.nullable().default(null),
});

export const PUBLIC_TAG_SORT_FIELDS = ['gamesCount', 'name'] as const;

/** `GET /v1/tags`: visible tags, most used first by default. */
export const ListPublicTagsQuerySchema = PaginationQuerySchema.extend({
  /**
   * Only the tags of the public games in this category, counted there (the category page's tag pills).
   * A tag no such game has is left out.
   */
  category: SlugSchema.optional(),
  sort: z.enum(sortValues(PUBLIC_TAG_SORT_FIELDS)).default('-gamesCount'),
});

export const PublicTagParamsSchema = SlugParamsSchema;

export type PublicTag = z.infer<typeof PublicTagSchema>;
export type PublicTagPage = z.infer<typeof PublicTagPageSchema>;
export type ListPublicTagsQuery = z.infer<typeof ListPublicTagsQuerySchema>;
