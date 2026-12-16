/**
 * Contracts of the admin developer routes, `/v1/admin/developers…` (kyp/backend/api-design.md,
 * developers). There is no delete route (decision 0028 section 9).
 */
import { z } from 'zod';

import { HttpsUrlSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import { GameStatusSchema, SubmissionStatusSchema } from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';

export const DeveloperNameSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(120, 'Use at most 120 characters.');

export const AdminDeveloperListItemSchema = z.object({
  id: IdSchema,
  name: z.string(),
  contactName: z.string(),
  email: z.string(),
  website: z.string().nullable(),
  isEmailVerified: z.boolean(),
  submissionsCount: z.number().int().min(0),
  gamesCount: z.number().int().min(0),
  lastSubmissionAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const DeveloperSubmissionSummarySchema = z.object({
  id: IdSchema,
  gameTitle: z.string(),
  status: SubmissionStatusSchema,
  createdAt: z.iso.datetime(),
});

export const DeveloperGameSummarySchema = z.object({
  id: IdSchema,
  title: z.string(),
  slug: z.string(),
  status: GameStatusSchema,
});

export const AdminDeveloperSchema = AdminDeveloperListItemSchema.extend({
  emailVerifiedAt: z.iso.datetime().nullable(),
  /** Staff only; plain text. */
  internalNotes: z.string(),
  /** Newest first. */
  submissions: z.array(DeveloperSubmissionSummarySchema),
  /** Games converted from their submissions (in the bin included), newest first. */
  games: z.array(DeveloperGameSummarySchema),
});

export const DEVELOPER_SORT_FIELDS = ['name', 'createdAt', 'lastSubmissionAt'] as const;

export const ListDevelopersQuerySchema = PaginationQuerySchema.extend({
  /** Part of the name, contact name or email. */
  q: z.string().trim().min(1).max(100).optional(),
  verified: z.enum(['true', 'false']).optional(),
  sort: z.enum(sortValues(DEVELOPER_SORT_FIELDS)).default('-createdAt'),
});

export const DeveloperParamsSchema = z.object({ developerId: IdSchema });

/** `PATCH`: the email is the developer's identity and is not edited here. */
export const UpdateDeveloperBodySchema = z
  .strictObject({
    name: DeveloperNameSchema.optional(),
    contactName: z.string().trim().max(120, 'Use at most 120 characters.').optional(),
    website: HttpsUrlSchema.nullable().optional(),
    internalNotes: z.string().max(10_000, 'Use at most 10,000 characters.').optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

export type AdminDeveloperListItem = z.infer<typeof AdminDeveloperListItemSchema>;
export type AdminDeveloper = z.infer<typeof AdminDeveloperSchema>;
export type ListDevelopersQuery = z.infer<typeof ListDevelopersQuerySchema>;
export type UpdateDeveloperBody = z.infer<typeof UpdateDeveloperBodySchema>;
