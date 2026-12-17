/**
 * The admin dashboard, `GET /v1/admin/dashboard` (kyp/backend/api-design.md, analytics). Phase 2 ships the
 * catalogue and build numbers the admin shell needs (P2-BE-25); Phase 7 (P7-BE-08) adds activity for a date
 * range, popular games, pending submissions, queues, storage, recent activity and the ad status.
 *
 * Each Phase 7 part is `null` for an admin without the permission of its detail screen, so a card is never
 * shown with numbers its reader may not open. A part that could not be read (the job queues unreachable, for
 * example) is `null` too and is named in `unavailable`, so one broken source never fails the whole dashboard
 * and the panel can say "could not be read" instead of hiding the card (BE-0033).
 */
import { z } from 'zod';

import { AdReportMetricsSchema, AdReportStatusSchema } from '../ads/ad-reports.schemas.js';
import { AdProviderKeySchema } from '../ads/ad-enums.js';
import { AuditLogListItemSchema } from '../audit/audit.schemas.js';
import { CalendarDateSchema } from '../common/formats.js';
import { checkDateRange, DateRangeSchema } from '../common/date-range.js';
import { IdSchema } from '../common/ids.js';
import { BuildStatusSchema, GameStatusSchema, type BuildStatus } from '../common/statuses.js';
import { StorageSummarySchema, SystemQueueSchema } from '../system/system.schemas.js';

/** Builds that are still on their way to `READY`: the "in progress" number. */
export const BUILD_STATUSES_IN_PROGRESS = [
  'UPLOADING',
  'QUEUED',
  'SCANNING',
  'PROCESSING',
] as const satisfies readonly BuildStatus[];

/** Builds that ended without becoming playable: the "failed" number. */
export const BUILD_STATUSES_FAILED = [
  'FAILED',
  'REJECTED',
] as const satisfies readonly BuildStatus[];

/** How many of the newest builds the dashboard lists. */
export const DASHBOARD_RECENT_BUILDS = 5;

export const DashboardRecentBuildSchema = z.object({
  id: IdSchema,
  gameId: IdSchema,
  gameTitle: z.string(),
  versionNumber: z.number().int().min(1),
  status: BuildStatusSchema,
  createdAt: z.iso.datetime(),
});

/** The range the dashboard shows when none is asked for: the last 7 days, today included. */
export const DASHBOARD_DEFAULT_RANGE_DAYS = 7;
/** How many popular games and recent audit entries the dashboard lists. */
export const DASHBOARD_POPULAR_GAMES = 5;
export const DASHBOARD_RECENT_ACTIVITY = 10;

/**
 * `GET /v1/admin/dashboard?from=&to=`: both dates or neither (then the last `DASHBOARD_DEFAULT_RANGE_DAYS`
 * days); the report range rule applies.
 */
export const AdminDashboardQuerySchema = z
  .object({ from: CalendarDateSchema.optional(), to: CalendarDateSchema.optional() })
  .superRefine((query, context) => {
    if (query.from === undefined && query.to === undefined) {
      return;
    }
    if (query.from === undefined || query.to === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'Choose both dates, or neither.',
        path: [query.from === undefined ? 'from' : 'to'],
      });
      return;
    }
    checkDateRange({ from: query.from, to: query.to }, context);
  });

const count = z.number().int().min(0);

/** One popular game of the range: the most launch attempts first (our own counts, analytics.md section 9). */
export const DashboardPopularGameSchema = z.object({
  game: z.object({ id: IdSchema, title: z.string(), slug: z.string() }),
  launchAttempts: count,
  /** An estimate: per-tab visitors per day, summed (decision 0030 section 3). */
  estimatedVisitors: count,
});

/** Game activity in the range, from the daily summaries (`analytics.view`). */
export const DashboardActivitySchema = z.object({
  range: DateRangeSchema,
  launchAttempts: count,
  successfulLoads: count,
  estimatedVisitors: count,
  /** One row per day of the range, zeros included. */
  days: z.array(
    z.object({ date: CalendarDateSchema, launchAttempts: count, estimatedVisitors: count }),
  ),
  popularGames: z.array(DashboardPopularGameSchema).max(DASHBOARD_POPULAR_GAMES),
});

/**
 * Ad performance for the range, as `GET /v1/admin/ads/reports` gives it (`ads.view`): the provider numbers
 * only, `WAITING_FOR_PROVIDER_APPROVAL` with zero totals while no provider has reported.
 */
export const DashboardAdsSchema = z.object({
  status: AdReportStatusSchema,
  providers: z.array(AdProviderKeySchema),
  currency: z.string().nullable(),
  totals: AdReportMetricsSchema,
});

/** The Phase 7 parts, each `null` without its permission or when it could not be read. */
export const DASHBOARD_PARTS = [
  'activity',
  'pendingSubmissions',
  'queues',
  'storage',
  'recentActivity',
  'ads',
] as const;
export const DashboardPartSchema = z.enum(DASHBOARD_PARTS);

/**
 * Counts leave out games in the bin and their builds, and builds whose files were deleted, so they match
 * what the games list and the version history show.
 */
export const AdminDashboardSchema = z.object({
  /** Every status, `0` when no game has it. */
  gamesByStatus: z.record(GameStatusSchema, z.number().int().min(0)),
  /** Builds in `UPLOADING`, `QUEUED`, `SCANNING` or `PROCESSING`. */
  buildsInProgress: z.number().int().min(0),
  /** Builds in `FAILED` or `REJECTED`. */
  buildsFailed: z.number().int().min(0),
  /** The newest builds, newest first; `null` for an admin without `games.view`, who may not see games. */
  recentBuilds: z.array(DashboardRecentBuildSchema).max(DASHBOARD_RECENT_BUILDS).nullable(),
  // ── Phase 7 (P7-BE-08) ──
  /** Launches, estimated visitors and popular games for the range; `null` without `analytics.view`. */
  activity: DashboardActivitySchema.nullable(),
  /**
   * Submissions in `PENDING_REVIEW`: the same count as `submissionsPendingReview` of
   * `GET /v1/admin/inbox-counts` (one counting function); `null` without `submissions.view`.
   */
  pendingSubmissions: count.nullable(),
  /** Each queue's job counts, as `GET /v1/admin/system/queues`; `null` without `games.view`. */
  queues: z.array(SystemQueueSchema).nullable(),
  /** The last storage measurement; `null` without `settings.manage`. */
  storage: StorageSummarySchema.nullable(),
  /** The newest audit entries, newest first; `null` without `audit-logs.view` (decision 0030 section 7). */
  recentActivity: z.array(AuditLogListItemSchema).max(DASHBOARD_RECENT_ACTIVITY).nullable(),
  /** Ad performance for the range; `null` without `ads.view`. */
  ads: DashboardAdsSchema.nullable(),
  /**
   * The parts the admin may see that could not be read this time; each of them is `null` above. Empty when
   * everything answered. A part the admin may not see is never listed.
   */
  unavailable: z.array(DashboardPartSchema),
});

export type AdminDashboardQuery = z.infer<typeof AdminDashboardQuerySchema>;
export type DashboardRecentBuild = z.infer<typeof DashboardRecentBuildSchema>;
export type DashboardPopularGame = z.infer<typeof DashboardPopularGameSchema>;
export type DashboardActivity = z.infer<typeof DashboardActivitySchema>;
export type DashboardAds = z.infer<typeof DashboardAdsSchema>;
export type DashboardPart = z.infer<typeof DashboardPartSchema>;
export type AdminDashboard = z.infer<typeof AdminDashboardSchema>;
