/**
 * Contracts of the admin category routes, `/v1/admin/categories…` (kyp/backend/api-design.md, categories).
 * The public shapes are in public-category.schemas.ts.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { SlugSchema } from '../common/slug.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';

/** Categories nest at most three levels deep (database-design.md section 5). */
export const CATEGORY_MAX_DEPTH = 3;
/** The admin list returns every category at once, so the total is capped. */
export const CATEGORY_MAX_COUNT = 500;
/** One reorder request covers the children of one parent. */
const MAX_REORDER_IDS = CATEGORY_MAX_COUNT;

const CategoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(60, 'Use at most 60 characters.');

/** Rich text, cleaned by the server's sanitiser (P2-BE-08) before it is stored. */
const CategoryDescriptionHtmlSchema = z.string().max(20_000, 'Use at most 20,000 characters.');

/** The hue of the category's colour in the design system, 0 to 359. */
const ColorHueSchema = z.number().int().min(0).max(359);

export const AdminCategorySchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  parentId: IdSchema.nullable(),
  /** 1 for a top-level category, up to `CATEGORY_MAX_DEPTH`. */
  depth: z.number().int().min(1).max(CATEGORY_MAX_DEPTH),
  descriptionHtml: z.string(),
  iconMediaId: IdSchema.nullable(),
  bannerMediaId: IdSchema.nullable(),
  /** The icon as the form shows it; a category editor may not have `media.manage` to read it alone. */
  icon: MediaAssetSummarySchema.nullable(),
  /** The banner, likewise. */
  banner: MediaAssetSummarySchema.nullable(),
  colorHue: ColorHueSchema.nullable(),
  isVisible: z.boolean(),
  isFeatured: z.boolean(),
  isIndexable: z.boolean(),
  sortOrder: z.number().int(),
  /** Published games in the category that the public sees (a disabled game is not counted). */
  gamesCount: z.number().int().min(0),
  /** All games in the category, any status: deleting it needs a target when this is above zero. */
  allGamesCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/**
 * `GET /v1/admin/categories`: every category in tree order (each parent followed by its children, by
 * `sortOrder`), flat with `parentId` and `depth`, so the admin panel draws the tree without recursion.
 */
export const AdminCategoryTreeSchema = z.object({ data: z.array(AdminCategorySchema) });

export const CategoryParamsSchema = z.object({ categoryId: IdSchema });

export const CreateCategoryBodySchema = z.strictObject({
  name: CategoryNameSchema,
  /** Left out: made from the name. */
  slug: SlugSchema.optional(),
  parentId: IdSchema.nullable().default(null),
  descriptionHtml: CategoryDescriptionHtmlSchema.default(''),
  iconMediaId: IdSchema.nullable().default(null),
  bannerMediaId: IdSchema.nullable().default(null),
  colorHue: ColorHueSchema.nullable().default(null),
  isVisible: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isIndexable: z.boolean().default(true),
});

export const UpdateCategoryBodySchema = z
  .strictObject({
    name: CategoryNameSchema.optional(),
    slug: SlugSchema.optional(),
    /** Moves the category; the service refuses cycles and a depth above `CATEGORY_MAX_DEPTH`. */
    parentId: IdSchema.nullable().optional(),
    descriptionHtml: CategoryDescriptionHtmlSchema.optional(),
    iconMediaId: IdSchema.nullable().optional(),
    bannerMediaId: IdSchema.nullable().optional(),
    colorHue: ColorHueSchema.nullable().optional(),
    isVisible: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    isIndexable: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `PUT /v1/admin/categories/order`: the children of one parent, in their new order. */
export const ReorderCategoriesBodySchema = z.strictObject({
  parentId: IdSchema.nullable(),
  orderedIds: z
    .array(IdSchema)
    .min(1)
    .max(MAX_REORDER_IDS)
    .refine((ids) => new Set(ids).size === ids.length, 'Each category may appear once.'),
});

/** `POST /v1/admin/categories/{categoryId}/merge`: moves every game to the target, then deletes the source. */
export const MergeCategoryBodySchema = z.strictObject({ targetCategoryId: IdSchema });

/** `DELETE /v1/admin/categories/{categoryId}?targetCategoryId=…`: where the category's games go. */
export const DeleteCategoryQuerySchema = z.object({ targetCategoryId: IdSchema.optional() });

export type AdminCategory = z.infer<typeof AdminCategorySchema>;
export type CreateCategoryBody = z.infer<typeof CreateCategoryBodySchema>;
export type UpdateCategoryBody = z.infer<typeof UpdateCategoryBodySchema>;
export type ReorderCategoriesBody = z.infer<typeof ReorderCategoriesBodySchema>;
export type MergeCategoryBody = z.infer<typeof MergeCategoryBodySchema>;
export type DeleteCategoryQuery = z.infer<typeof DeleteCategoryQuerySchema>;
