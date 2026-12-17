/**
 * The admin dashboard (kyp/backend/api-design.md, analytics; kyp/backend/analytics.md section 9).
 *
 * - Phase 2 (P2-BE-25): games per status, builds in progress, failed builds and the newest builds. Games in
 *   the bin and builds whose files were deleted are left out, so the numbers match the games list and what
 *   an admin can still act on. The newest builds name their games, so they need `games.view`; the counts
 *   need only `dashboard.view`.
 * - Phase 7 (P7-BE-08): six parts, each read from the source its detail screen reads, so a number on the
 *   dashboard is the number on that screen for the same range. Each is `null` for an admin without the
 *   permission of its detail screen (BE-0030).
 * - A Phase 7 part that cannot be read (the job queues unreachable, for example) is `null` and named in
 *   `unavailable`; the rest of the dashboard still answers (BE-0033). The Phase 2 numbers are the
 *   dashboard itself: if they fail, the request fails.
 */
import {
  AdminDashboardSchema,
  AdReportQuerySchema,
  AnalyticsGamesQuerySchema,
  BUILD_STATUSES_FAILED,
  BUILD_STATUSES_IN_PROGRESS,
  DASHBOARD_DEFAULT_RANGE_DAYS,
  DASHBOARD_PARTS,
  DASHBOARD_POPULAR_GAMES,
  DASHBOARD_RECENT_ACTIVITY,
  DASHBOARD_RECENT_BUILDS,
  GAME_STATUSES,
  type AdminDashboard,
  type AdminDashboardQuery,
  type AdReport,
  type AdReportQuery,
  type AuditLogListItem,
  type DashboardActivity,
  type DashboardAds,
  type DashboardPart,
  type PermissionKey,
  type StorageSummary,
  type SystemQueue,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Clock } from '../../common/time/clock.js';
import type { DashboardRepository } from './dashboard.repository.js';
import type { AnalyticsReportsService } from './reports.service.js';

/** The permission of each part's detail screen (BE-0030, "Dashboard and system"). */
export const DASHBOARD_PART_PERMISSIONS: Readonly<Record<DashboardPart, PermissionKey>> = {
  activity: 'analytics.view',
  pendingSubmissions: 'submissions.view',
  queues: 'games.view',
  storage: 'settings.manage',
  recentActivity: 'audit-logs.view',
  ads: 'ads.view',
};

/** Where the Phase 7 parts come from: the same readers as their detail screens. */
export interface DashboardSources {
  /** The analytics reports (`/v1/admin/analytics/overview` and `/games`). */
  reports: Pick<AnalyticsReportsService, 'overview' | 'games'>;
  /** The inbox count `submissionsPendingReview`. */
  countPendingSubmissions: () => Promise<number>;
  /** `GET /v1/admin/system/queues`' counts. */
  queueCounts: () => Promise<SystemQueue[]>;
  /** The newest `measure-storage-usage` snapshot, short. */
  storageSummary: () => Promise<StorageSummary>;
  /** The first page of the audit log. */
  newestAuditEntries: (limit: number) => Promise<AuditLogListItem[]>;
  /** `GET /v1/admin/ads/reports`. */
  adReport: (query: AdReportQuery) => Promise<AdReport>;
}

export interface DashboardService {
  get(actor: AdminSessionContext, query: AdminDashboardQuery): Promise<AdminDashboard>;
}

const DAY_MS = 86_400_000;

/** The asked range, or the last `DASHBOARD_DEFAULT_RANGE_DAYS` days up to today (UTC), today included. */
export function dashboardRangeOf(
  query: AdminDashboardQuery,
  now: Date,
): { from: string; to: string } {
  if (query.from !== undefined && query.to !== undefined) {
    return { from: query.from, to: query.to };
  }
  const today = now.toISOString().slice(0, 10);
  const from = new Date(Date.parse(today) - (DASHBOARD_DEFAULT_RANGE_DAYS - 1) * DAY_MS);
  return { from: from.toISOString().slice(0, 10), to: today };
}

async function readActivity(
  reports: DashboardSources['reports'],
  range: { from: string; to: string },
): Promise<DashboardActivity> {
  const [overview, games] = await Promise.all([
    reports.overview(range),
    reports.games(
      AnalyticsGamesQuerySchema.parse({
        ...range,
        sort: '-launchAttempts',
        pageSize: DASHBOARD_POPULAR_GAMES,
      }),
    ),
  ]);
  return {
    range,
    launchAttempts: overview.totals.launchAttempts,
    successfulLoads: overview.totals.successfulLoads,
    estimatedVisitors: overview.totals.estimatedVisitors,
    days: overview.days.map((day) => ({
      date: day.date,
      launchAttempts: day.launchAttempts,
      estimatedVisitors: day.estimatedVisitors,
    })),
    // A game with page views but no launch is not popular.
    popularGames: games.data
      .filter((row) => row.launchAttempts > 0)
      .map((row) => ({
        game: { id: row.game.id, title: row.game.title, slug: row.game.slug },
        launchAttempts: row.launchAttempts,
        estimatedVisitors: row.estimatedVisitors,
      })),
  };
}

/** The ad report's status and totals: zero totals and the waiting status while no provider reported. */
async function readAds(
  adReport: DashboardSources['adReport'],
  range: { from: string; to: string },
): Promise<DashboardAds> {
  const report = await adReport(AdReportQuerySchema.parse(range));
  return {
    status: report.status,
    providers: report.providers,
    currency: report.currency,
    totals: report.totals,
  };
}

export function createDashboardService({
  repository,
  sources,
  clock,
  logger,
}: {
  repository: DashboardRepository;
  sources: DashboardSources;
  clock: Clock;
  logger: Logger;
}): DashboardService {
  return {
    async get(actor, query) {
      const range = dashboardRangeOf(query, clock.now());
      const failed = new Set<DashboardPart>();

      /** One Phase 7 part: `null` without its permission, or when it fails (then named in `failed`). */
      async function part<Value>(name: DashboardPart, read: () => Promise<Value>) {
        if (!actor.permissions.includes(DASHBOARD_PART_PERMISSIONS[name])) {
          return null;
        }
        try {
          return await read();
        } catch (error) {
          logger.warn({ err: error, part: name }, 'a dashboard part could not be read');
          failed.add(name);
          return null;
        }
      }

      const mayListBuilds = actor.permissions.includes('games.view');
      const [
        groups,
        buildsInProgress,
        buildsFailed,
        recentBuilds,
        activity,
        pendingSubmissions,
        queues,
        storage,
        recentActivity,
        ads,
      ] = await Promise.all([
        repository.countGamesByStatus(),
        repository.countBuilds(BUILD_STATUSES_IN_PROGRESS),
        repository.countBuilds(BUILD_STATUSES_FAILED),
        mayListBuilds ? repository.findRecentBuilds(DASHBOARD_RECENT_BUILDS) : null,
        part('activity', async () => readActivity(sources.reports, range)),
        part('pendingSubmissions', sources.countPendingSubmissions),
        part('queues', sources.queueCounts),
        part('storage', sources.storageSummary),
        part('recentActivity', async () => sources.newestAuditEntries(DASHBOARD_RECENT_ACTIVITY)),
        part('ads', async () => readAds(sources.adReport, range)),
      ]);
      const countOf = new Map(groups.map((group) => [group.status, group.count]));
      return {
        // Every status, also those no game has.
        gamesByStatus: AdminDashboardSchema.shape.gamesByStatus.parse(
          Object.fromEntries(GAME_STATUSES.map((status) => [status, countOf.get(status) ?? 0])),
        ),
        buildsInProgress,
        buildsFailed,
        recentBuilds:
          recentBuilds?.map((build) => ({
            id: build.id,
            gameId: build.gameId,
            gameTitle: build.game.title,
            versionNumber: build.versionNumber,
            status: build.status,
            createdAt: build.createdAt.toISOString(),
          })) ?? null,
        activity,
        pendingSubmissions,
        queues,
        storage,
        recentActivity,
        ads,
        // In the contract's order, whatever order the reads finished in.
        unavailable: DASHBOARD_PARTS.filter((name) => failed.has(name)),
      };
    },
  };
}
