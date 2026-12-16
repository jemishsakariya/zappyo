/**
 * Contracts of the game report routes: `POST /v1/games/{slug}/reports` and `/v1/admin/game-reports…`
 * (kyp/backend/api-design.md, game-reports; decision 0028 section 2). The reasons are the spec's list
 * (section 14).
 */
import { z } from 'zod';

import { BotCheckTokenSchema } from '../common/bot-check.js';
import { EmailSchema } from '../common/email.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import { GameStatusSchema } from '../common/statuses.js';
import {
  InboxAdminSchema,
  InboxEventSchema,
  InboxPrioritySchema,
  InboxStatusFilterSchema,
  InboxStatusSchema,
} from '../inbox/inbox.schemas.js';

export const GAME_REPORT_REASONS = [
  'NOT_LOADING',
  'BROKEN_CONTROLS',
  'INAPPROPRIATE',
  'COPYRIGHT',
  'MISLEADING',
  'ADVERTISING',
  'OTHER',
] as const;
export const GameReportReasonSchema = z.enum(GAME_REPORT_REASONS);

/** A copyright report starts at `HIGH` priority and emails staff (P6-BE-14). */
export const HIGH_PRIORITY_GAME_REPORT_REASONS: readonly GameReportReason[] = ['COPYRIGHT'];

export const GameReportSlugParamsSchema = z.object({ slug: SlugSchema });

/** `<width>x<height>` of the visitor's window, for example `1280x720`. */
export const ViewportSchema = z
  .string()
  .regex(/^[1-9]\d{1,4}x[1-9]\d{1,4}$/, 'Use <width>x<height>, for example 1280x720.');

/**
 * `POST /v1/games/{slug}/reports`, with the `Idempotency-Key` header and a bot-check token. The dialog adds
 * the active build, the page address and the window size by itself.
 */
export const CreateGameReportBodySchema = z.strictObject({
  reason: GameReportReasonSchema,
  message: z.string().trim().max(2_000, 'Use at most 2,000 characters.').default(''),
  /** Optional, for a reply. An empty field counts as none. */
  reporterEmail: z.union([z.literal(''), EmailSchema]).optional(),
  /** The build the visitor played; ignored unless it belongs to the game. */
  buildId: IdSchema.optional(),
  pageUrl: z.url().max(2_000).optional(),
  viewport: ViewportSchema.optional(),
  botCheckToken: BotCheckTokenSchema,
});

/** `201` from the report route. Nothing about the stored row is returned to the visitor. */
export const GameReportSentSchema = z.object({ sent: z.literal(true) });

export const GameReportParamsSchema = z.object({ reportId: IdSchema });

export const GAME_REPORT_SORT_FIELDS = ['createdAt', 'updatedAt', 'priority'] as const;

export const ListGameReportsQuerySchema = PaginationQuerySchema.extend({
  gameId: IdSchema.optional(),
  reason: GameReportReasonSchema.optional(),
  status: InboxStatusFilterSchema.optional(),
  priority: InboxPrioritySchema.optional(),
  sort: z.enum(sortValues(GAME_REPORT_SORT_FIELDS)).default('-createdAt'),
});

export const GameReportGameSchema = z.object({
  id: IdSchema,
  title: z.string(),
  slug: z.string(),
  status: GameStatusSchema,
  isDisabled: z.boolean(),
});

export const AdminGameReportListItemSchema = z.object({
  id: IdSchema,
  game: GameReportGameSchema,
  reason: GameReportReasonSchema,
  status: InboxStatusSchema,
  priority: InboxPrioritySchema,
  /** Open reports (`NEW`, `IN_PROGRESS`) of the same game, this one included when it is open. */
  similarOpenCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AdminGameReportSchema = AdminGameReportListItemSchema.extend({
  message: z.string(),
  reporterEmail: z.string().nullable(),
  buildId: IdSchema.nullable(),
  pageUrl: z.string().nullable(),
  viewport: z.string().nullable(),
  userAgent: z.string().nullable(),
  resolution: z.string(),
  resolvedAt: z.iso.datetime().nullable(),
  resolvedBy: InboxAdminSchema.nullable(),
  /** Notes and changes, oldest first. */
  events: z.array(InboxEventSchema),
});

export type GameReportReason = z.infer<typeof GameReportReasonSchema>;
export type CreateGameReportBody = z.infer<typeof CreateGameReportBodySchema>;
export type GameReportSent = z.infer<typeof GameReportSentSchema>;
export type ListGameReportsQuery = z.infer<typeof ListGameReportsQuerySchema>;
export type AdminGameReportListItem = z.infer<typeof AdminGameReportListItemSchema>;
export type AdminGameReport = z.infer<typeof AdminGameReportSchema>;
