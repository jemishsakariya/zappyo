/**
 * The public collection resources, `GET /v1/collections` and `GET /v1/collections/{slug}`
 * (kyp/backend/api-design.md, collections; decision BE-0016). Only published collections appear, and inside
 * them only the games the public may see.
 */
import { z } from 'zod';

import { PaginationMetaSchema, PaginationQuerySchema } from '../common/pagination.js';
import { SlugParamsSchema } from '../common/slug.js';
import { PublicGameSummarySchema } from '../games/public-game.schemas.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';

export const PublicCollectionListItemSchema = z.object({
  slug: z.string(),
  title: z.string(),
  /** The widest ready variant of the cover, or `null`. */
  coverUrl: z.url().nullable(),
  coverAltText: z.string(),
  /** `false`: the collection page asks search engines not to index it. */
  isIndexable: z.boolean(),
  /** Games in the collection the public may see. */
  gamesCount: z.number().int().min(0),
  publishedAt: z.iso.datetime(),
});

/** One collection page: the collection, and one page of its games in the admins' order. */
export const PublicCollectionSchema = PublicCollectionListItemSchema.extend({
  descriptionHtml: z.string(),
  games: z.array(PublicGameSummarySchema),
  /**
   * The page's final SEO values (P4-BE-02). An answer saved before this field existed (the website's data
   * cache) reads as `null`, and the website falls back to its own defaults.
   */
  seo: PublicSeoSchema.nullable().default(null),
});

/** `GET /v1/collections/{slug}?page=&pageSize=`: `meta` describes the page of `data.games`. */
export const PublicCollectionPageSchema = z.object({
  data: PublicCollectionSchema,
  meta: PaginationMetaSchema,
});

export const ListPublicCollectionsQuerySchema = PaginationQuerySchema;
export const PublicCollectionQuerySchema = PaginationQuerySchema;
export const PublicCollectionParamsSchema = SlugParamsSchema;

export type PublicCollectionListItem = z.infer<typeof PublicCollectionListItemSchema>;
export type PublicCollection = z.infer<typeof PublicCollectionSchema>;
export type PublicCollectionPage = z.infer<typeof PublicCollectionPageSchema>;
