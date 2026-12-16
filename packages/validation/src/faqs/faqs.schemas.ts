/**
 * Contracts of the FAQ routes (kyp/backend/api-design.md, faqs). A group holds ordered questions. Its scope
 * says where it shows: `GLOBAL` on `/faq`, `DEVELOPER` on the developer pages, `GAME` on one game's page and
 * `CATEGORY` on one category's page. A game or category group names its owner; the others name none.
 *
 * Game and category groups save with `faqs.manage` or the owner's edit permission (decision 0025 point 3).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { FaqScopeSchema, type FaqScope } from '../content/content-enums.js';

/** The most questions one group holds. */
export const FAQ_GROUP_MAX_QUESTIONS = 100;

/** The scopes whose groups have no owner: the website asks for them by scope. */
export const PUBLIC_FAQ_SCOPES = ['GLOBAL', 'DEVELOPER'] as const satisfies readonly FaqScope[];

const GroupTitleSchema = z
  .string()
  .trim()
  .min(1, 'Enter a title.')
  .max(120, 'Use at most 120 characters.');
const QuestionSchema = z
  .string()
  .trim()
  .min(1, 'Enter the question.')
  .max(300, 'Use at most 300 characters.');
/** Rich text, cleaned by the server's sanitiser (P2-BE-08) before it is stored. */
const AnswerHtmlSchema = z.string().max(20_000, 'Use at most 20,000 characters.');

export const AdminFaqSchema = z.object({
  id: IdSchema,
  groupId: IdSchema,
  question: z.string(),
  answerHtml: z.string(),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AdminFaqGroupSchema = z.object({
  id: IdSchema,
  scope: FaqScopeSchema,
  gameId: IdSchema.nullable(),
  categoryId: IdSchema.nullable(),
  /** The game's title or the category's name, for the list; `null` for a global or developer group. */
  ownerName: z.string().nullable(),
  title: z.string(),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  /** Every question, hidden ones too, in order. */
  faqs: z.array(AdminFaqSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `GET /v1/admin/faq-groups`: groups of every scope, or of one scope, game or category. */
export const ListFaqGroupsQuerySchema = PaginationQuerySchema.extend({
  scope: FaqScopeSchema.optional(),
  gameId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
});

/** A game group names a game, a category group a category, and the others neither. */
function ownerMatchesScope(body: {
  scope: FaqScope;
  gameId?: string | undefined;
  categoryId?: string | undefined;
}): boolean {
  const hasGame = body.gameId !== undefined;
  const hasCategory = body.categoryId !== undefined;
  switch (body.scope) {
    case 'GAME':
      return hasGame && !hasCategory;
    case 'CATEGORY':
      return hasCategory && !hasGame;
    default:
      return !hasGame && !hasCategory;
  }
}

/** `POST /v1/admin/faq-groups`: the group goes after the other groups of its place. */
export const CreateFaqGroupBodySchema = z
  .strictObject({
    scope: FaqScopeSchema,
    gameId: IdSchema.optional(),
    categoryId: IdSchema.optional(),
    title: GroupTitleSchema,
    isVisible: z.boolean().default(true),
  })
  .refine(ownerMatchesScope, {
    message: 'A game group needs a game, a category group a category, and other groups neither.',
  });

/** `PATCH /v1/admin/faq-groups/{groupId}`: the scope and owner never change. */
export const UpdateFaqGroupBodySchema = z
  .strictObject({
    title: GroupTitleSchema.optional(),
    isVisible: z.boolean().optional(),
    /** The group's place among the groups of its scope and owner (smaller first). */
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `POST /v1/admin/faq-groups/{groupId}/faqs`: the question goes last. */
export const CreateFaqBodySchema = z.strictObject({
  question: QuestionSchema,
  answerHtml: AnswerHtmlSchema,
  isVisible: z.boolean().default(true),
});

/** `PATCH /v1/admin/faqs/{faqId}`. */
export const UpdateFaqBodySchema = z
  .strictObject({
    question: QuestionSchema.optional(),
    answerHtml: AnswerHtmlSchema.optional(),
    isVisible: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `PUT /v1/admin/faq-groups/{groupId}/faqs/order`: every question of the group, once, in its new order. */
export const ReorderFaqsBodySchema = z.strictObject({
  faqIds: z
    .array(IdSchema)
    .min(1)
    .max(FAQ_GROUP_MAX_QUESTIONS)
    .refine((ids) => new Set(ids).size === ids.length, 'Each question may appear once.'),
});

export const FaqGroupParamsSchema = z.object({ groupId: IdSchema });
export const FaqParamsSchema = z.object({ faqId: IdSchema });

/** One group as the website shows it: only visible questions, in order. */
export const PublicFaqGroupSchema = z.object({
  title: z.string(),
  faqs: z.array(z.object({ question: z.string(), answerHtml: z.string() })),
});

/** `GET /v1/faqs?scope=`: the visible groups of the site FAQ or the developer FAQ. */
export const PublicFaqsQuerySchema = z.object({ scope: z.enum(PUBLIC_FAQ_SCOPES) });

export type AdminFaq = z.infer<typeof AdminFaqSchema>;
export type AdminFaqGroup = z.infer<typeof AdminFaqGroupSchema>;
export type ListFaqGroupsQuery = z.infer<typeof ListFaqGroupsQuerySchema>;
export type CreateFaqGroupBody = z.infer<typeof CreateFaqGroupBodySchema>;
export type UpdateFaqGroupBody = z.infer<typeof UpdateFaqGroupBodySchema>;
export type CreateFaqBody = z.infer<typeof CreateFaqBodySchema>;
export type UpdateFaqBody = z.infer<typeof UpdateFaqBodySchema>;
export type ReorderFaqsBody = z.infer<typeof ReorderFaqsBodySchema>;
export type PublicFaqGroup = z.infer<typeof PublicFaqGroupSchema>;
export type PublicFaqScope = z.infer<typeof PublicFaqsQuerySchema>['scope'];
