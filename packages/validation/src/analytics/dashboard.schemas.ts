/**
 * The admin dashboard, `GET /v1/admin/dashboard` (kyp/backend/api-design.md, analytics). Phase 2 ships the
 * catalogue and build numbers the admin shell needs (P2-BE-25); Phase 7 adds submissions, jobs, storage and
 * recent activity.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { BuildStatusSchema, GameStatusSchema, type BuildStatus } from '../common/statuses.js';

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
});

export type DashboardRecentBuild = z.infer<typeof DashboardRecentBuildSchema>;
export type AdminDashboard = z.infer<typeof AdminDashboardSchema>;
