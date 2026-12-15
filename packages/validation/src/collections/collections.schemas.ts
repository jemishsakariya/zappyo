/**
 * Contracts of the admin collection routes, `/v1/admin/collections…` (kyp/backend/api-design.md,
 * collections; decision BE-0016). A collection is a hand-picked, ordered list of games with a title, a
 * description and a cover. The public shapes are in public-collection.schemas.ts.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { GameStatusSchema } from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';

/** `DRAFT` is seen by admins only; `PUBLISHED` is on the website. */
export const COLLECTION_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export const CollectionStatusSchema = z.enum(COLLECTION_STATUSES);

/** The most games one collection holds; the editor saves the whole list at once. */
export const COLLECTION_MAX_GAMES = 200;

const CollectionTitleSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(80, 'Use at most 80 characters.');

/** Rich text, cleaned by the server's sanitiser (P2-BE-08) before it is stored. */
const CollectionDescriptionHtmlSchema = z.string().max(20_000, 'Use at most 20,000 characters.');

/** One game of a collection as the editor lists it. Games in the bin are left out. */
export const AdminCollectionGameSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  title: z.string(),
  status: GameStatusSchema,
  /** `false`: the website leaves the game out (not published, disabled, or nothing to play). */
  isVisibleToPlayers: z.boolean(),
  thumbnail: MediaAssetSummarySchema.nullable(),
});

export const AdminCollectionSummarySchema = z.object({
  id: IdSchema,
  slug: z.string(),
  title: z.string(),
  status: CollectionStatusSchema,
  isIndexable: z.boolean(),
  coverMediaId: IdSchema.nullable(),
  /** The cover as the form shows it; a collection editor may not have `media.manage` to read it alone. */
  cover: MediaAssetSummarySchema.nullable(),
  /** Games in the list that are not in the bin, visible to players or not. */
  gamesCount: z.number().int().min(0),
  /** When it was first published; kept when it goes back to draft. */
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** One collection with its description and its games in order. */
export const AdminCollectionSchema = AdminCollectionSummarySchema.extend({
  descriptionHtml: z.string(),
  games: z.array(AdminCollectionGameSchema),
});

export const COLLECTION_SORT_FIELDS = ['title', 'createdAt', 'updatedAt'] as const;

export const ListCollectionsQuerySchema = PaginationQuerySchema.extend({
  /** Part of the title or slug. */
  q: z.string().trim().min(1).max(100).optional(),
  status: CollectionStatusSchema.optional(),
  sort: z.enum(sortValues(COLLECTION_SORT_FIELDS)).default('-updatedAt'),
});

export const CollectionParamsSchema = z.object({ collectionId: IdSchema });

export const CreateCollectionBodySchema = z.strictObject({
  title: CollectionTitleSchema,
  /** Left out: made from the title. */
  slug: SlugSchema.optional(),
  descriptionHtml: CollectionDescriptionHtmlSchema.default(''),
  coverMediaId: IdSchema.nullable().default(null),
  status: CollectionStatusSchema.default('DRAFT'),
  isIndexable: z.boolean().default(true),
});

export const UpdateCollectionBodySchema = z
  .strictObject({
    title: CollectionTitleSchema.optional(),
    slug: SlugSchema.optional(),
    descriptionHtml: CollectionDescriptionHtmlSchema.optional(),
    coverMediaId: IdSchema.nullable().optional(),
    status: CollectionStatusSchema.optional(),
    isIndexable: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `PUT /v1/admin/collections/{collectionId}/games`: the whole list, in its new order. */
export const ReplaceCollectionGamesBodySchema = z.strictObject({
  gameIds: z
    .array(IdSchema)
    .max(COLLECTION_MAX_GAMES, `A collection holds at most ${COLLECTION_MAX_GAMES} games.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Each game may appear once.'),
  updatedAt: LoadedUpdatedAtSchema,
});

export type CollectionStatus = z.infer<typeof CollectionStatusSchema>;
export type AdminCollectionGame = z.infer<typeof AdminCollectionGameSchema>;
export type AdminCollectionSummary = z.infer<typeof AdminCollectionSummarySchema>;
export type AdminCollection = z.infer<typeof AdminCollectionSchema>;
export type ListCollectionsQuery = z.infer<typeof ListCollectionsQuerySchema>;
export type CreateCollectionBody = z.infer<typeof CreateCollectionBodySchema>;
export type UpdateCollectionBody = z.infer<typeof UpdateCollectionBodySchema>;
export type ReplaceCollectionGamesBody = z.infer<typeof ReplaceCollectionGamesBodySchema>;
