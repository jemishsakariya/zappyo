/** Contracts of the admin tag routes, `/v1/admin/tags…` (kyp/backend/api-design.md, tags). */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';

const TagNameSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(40, 'Use at most 40 characters.');
const TagDescriptionSchema = z.string().trim().max(300, 'Use at most 300 characters.');

export const AdminTagSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  isVisible: z.boolean(),
  isIndexable: z.boolean(),
  /** Published games with the tag that the public sees (a disabled game is not counted). */
  gamesCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const TAG_SORT_FIELDS = ['name', 'gamesCount', 'createdAt'] as const;

export const ListTagsQuerySchema = PaginationQuerySchema.extend({
  /** Part of the name or slug. */
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(sortValues(TAG_SORT_FIELDS)).default('name'),
});

export const TagParamsSchema = z.object({ tagId: IdSchema });

export const CreateTagBodySchema = z.strictObject({
  name: TagNameSchema,
  /** Left out: made from the name. */
  slug: SlugSchema.optional(),
  description: TagDescriptionSchema.default(''),
  isVisible: z.boolean().default(true),
  isIndexable: z.boolean().default(true),
});

export const UpdateTagBodySchema = z
  .strictObject({
    name: TagNameSchema.optional(),
    slug: SlugSchema.optional(),
    description: TagDescriptionSchema.optional(),
    isVisible: z.boolean().optional(),
    isIndexable: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `POST /v1/admin/tags/{tagId}/merge`: every game keeps the target tag once; the source is deleted. */
export const MergeTagBodySchema = z.strictObject({ targetTagId: IdSchema });

export type AdminTag = z.infer<typeof AdminTagSchema>;
export type ListTagsQuery = z.infer<typeof ListTagsQuerySchema>;
export type CreateTagBody = z.infer<typeof CreateTagBodySchema>;
export type UpdateTagBody = z.infer<typeof UpdateTagBodySchema>;
export type MergeTagBody = z.infer<typeof MergeTagBodySchema>;
