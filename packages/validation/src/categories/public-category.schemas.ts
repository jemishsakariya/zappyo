/**
 * The public category resources, `GET /v1/categories` and `GET /v1/categories/{slug}`
 * (kyp/backend/api-design.md, categories; decision BE-0014). Only visible categories, under visible parents,
 * appear. `gamesCount` counts the games the public sees. FAQs and SEO data arrive with Phase 4.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { SlugParamsSchema } from '../common/slug.js';
import { PublicFaqGroupSchema } from '../faqs/faqs.schemas.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';
import { CATEGORY_MAX_DEPTH } from './categories.schemas.js';

/** One category of the public tree (sidebar, popular categories). */
export const PublicCategoryListItemSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The parent's slug, or `null` for a top-level category. */
  parentSlug: z.string().nullable(),
  /** 1 for a top-level category. */
  depth: z.number().int().min(1).max(CATEGORY_MAX_DEPTH),
  /** The hue (0–359) of the category's colour, or `null` for the default colour. */
  colorHue: z.number().int().min(0).max(359).nullable(),
  /** The icon's image, or `null`. */
  iconUrl: z.url().nullable(),
  /** Shown among the popular categories. */
  isFeatured: z.boolean(),
  /** `false`: the category page asks search engines not to index it. */
  isIndexable: z.boolean(),
  /** Games in this category (not its children) that the public sees. */
  gamesCount: z.number().int().min(0),
});

/** `GET /v1/categories`: every visible category in tree order, each parent before its children. */
export const PublicCategoryTreeSchema = z.object({ data: z.array(PublicCategoryListItemSchema) });

/** `GET /v1/categories/{slug}`: the category page's banner and text. */
export const PublicCategorySchema = PublicCategoryListItemSchema.extend({
  /**
   * The category's id, which `category_view` names (decision 0030 section 2). An answer cached before this
   * field existed reads as `null`: the page then sends no `category_view`.
   */
  id: IdSchema.nullable().default(null),
  /** Sanitised when saved; empty when the category has no description. */
  descriptionHtml: z.string(),
  /** The banner image, or `null`. */
  bannerUrl: z.url().nullable(),
  /** The parents, top first, for the breadcrumb. */
  ancestors: z.array(z.object({ slug: z.string(), name: z.string() })),
  /**
   * The page's final SEO values (P4-BE-02). An answer saved before this field existed (the website's data
   * cache) reads as `null`, and the website falls back to its own defaults.
   */
  seo: PublicSeoSchema.nullable().default(null),
  /**
   * The page's visible FAQ groups, in order, each with its visible questions (P4-BE-10). An answer saved
   * before this field existed reads as none.
   */
  faqs: z.array(PublicFaqGroupSchema).default([]),
});

export const PublicCategoryParamsSchema = SlugParamsSchema;

export type PublicCategoryListItem = z.infer<typeof PublicCategoryListItemSchema>;
export type PublicCategory = z.infer<typeof PublicCategorySchema>;
