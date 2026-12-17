/**
 * Game reports: a visitor reports a problem with a game, and staff work the report in the inbox
 * (kyp/backend/api-design.md, game-reports; decision 0028 sections 2 and 9; P6-BE-14).
 *
 * Rules:
 * - Only a game the public can see can be reported; any other slug is `404`, as on every public route.
 *   The route checks the rate limit, the bot check and the `Idempotency-Key` before this service runs.
 * - The page sends the build the visitor played, the page address and the window size. A build that is
 *   not one of the game's builds is dropped, not refused: the report still matters.
 * - A copyright report starts at `HIGH` priority and, after the commit, emails every staff address
 *   (`staff-copyright-report`). Other reasons start at `NORMAL` and send nothing.
 * - A report is stored with a keyed hash of the IP address and the user agent.
 * - Staff change the status, priority and resolution, and add notes, as in the contact inbox
 *   (`common/inbox`); closing a report records who closed it. Each list row and the detail carry how many
 *   open reports the same game has, so the panel can group them.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  GAME_REPORT_SORT_FIELDS,
  HIGH_PRIORITY_GAME_REPORT_REASONS,
  parseSort,
  type AdminGameReport,
  type AdminGameReportListItem,
  type CreateGameReportBody,
  type ListGameReportsQuery,
  type UpdateInboxItemBody,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import { ConflictError, NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { ApiEventRecorder } from '../analytics/index.js';
import { isClosedInboxStatus, planInboxUpdate, userAgentOf } from '../../common/inbox/index.js';
import type { Clock } from '../../common/time/clock.js';
import { toAdminGameReport, toAdminGameReportListItem } from './game-reports.mapper.js';
import type { Database, GameReportRow, GameReportsRepository } from './game-reports.repository.js';

export interface GameReportsService {
  /** Stores a visitor's report of the public game at `slug`. */
  create(slug: string, body: CreateGameReportBody, context: RequestContext): Promise<void>;
  list(query: ListGameReportsQuery): Promise<Page<AdminGameReportListItem>>;
  get(reportId: string): Promise<AdminGameReport>;
  update(
    actor: AdminSessionContext,
    reportId: string,
    body: UpdateInboxItemBody,
  ): Promise<AdminGameReport>;
}

export interface GameReportsServiceDependencies {
  database: DatabaseClient;
  repository: GameReportsRepository;
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  hashIp: IpHasher;
  clock: Clock;
  /** The admin panel's origin, for the link in the staff email. */
  adminOrigin: string;
  /** Records `game_report_submitted` for analytics (P7-BE-02); never fails the request. */
  recordEvent: ApiEventRecorder;
}

const GAME_NOT_FOUND_MESSAGE = 'Game not found.';
const NOT_FOUND_MESSAGE = 'This report does not exist.';
const STALE_MESSAGE = 'Someone else changed this report. Reload and try again.';

/** The panel's game reports inbox, with this report open (P6-AD-07). */
export function gameReportUrl(adminOrigin: string, reportId: string): string {
  const url = new URL('/inbox/game-reports', adminOrigin);
  url.searchParams.set('open', reportId);
  return url.toString();
}

export function createGameReportsService({
  database,
  repository,
  notifier,
  hashIp,
  clock,
  adminOrigin,
  recordEvent,
}: GameReportsServiceDependencies): GameReportsService {
  async function load(client: Database, reportId: string): Promise<GameReportRow> {
    const row = await repository.findById(client, reportId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  async function withSimilarCount(row: GameReportRow): Promise<AdminGameReport> {
    const counts = await repository.countOpenByGame(database, [row.gameId]);
    return toAdminGameReport(row, counts.get(row.gameId) ?? 0);
  }

  return {
    async create(slug, body, context) {
      const game = await repository.findReportableGame(database, slug);
      if (game === null) {
        throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND_MESSAGE);
      }
      const buildId =
        body.buildId !== undefined &&
        (await repository.isBuildOfGame(database, body.buildId, game.id))
          ? body.buildId
          : null;
      const isHighPriority = HIGH_PRIORITY_GAME_REPORT_REASONS.includes(body.reason);
      const reporterEmail =
        body.reporterEmail === undefined || body.reporterEmail === '' ? null : body.reporterEmail;
      const created = await runInTransaction(database, async (transaction) =>
        repository.create(transaction, {
          gameId: game.id,
          buildId,
          reason: body.reason,
          message: body.message,
          reporterEmail,
          pageUrl: body.pageUrl ?? null,
          viewport: body.viewport ?? null,
          priority: isHighPriority ? 'HIGH' : 'NORMAL',
          ipHash: hashIp(context.ip),
          userAgent: userAgentOf(context.userAgent),
        }),
      );
      await recordEvent(
        { name: 'game_report_submitted', properties: { gameId: game.id, reason: body.reason } },
        context,
      );
      if (body.reason === 'COPYRIGHT') {
        await notifier.notifyStaff(
          {
            template: 'staff-copyright-report',
            dedupeKey: `game-report:${created.id}`,
            variables: {
              gameTitle: game.title,
              message: body.message,
              reporterEmail,
              pageUrl: body.pageUrl ?? null,
              reportUrl: gameReportUrl(adminOrigin, created.id),
            },
          },
          {
            requestId: context.requestId,
            ...(reporterEmail === null ? {} : { replyTo: reporterEmail }),
          },
        );
      }
    },

    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            gameId: query.gameId,
            reason: query.reason,
            status: query.status,
            priority: query.priority,
            sort: parseSort(query.sort, GAME_REPORT_SORT_FIELDS),
          },
          window,
        );
        const counts = await repository.countOpenByGame(database, [
          ...new Set(items.map((item) => item.gameId)),
        ]);
        return {
          items: items.map((item) => toAdminGameReportListItem(item, counts.get(item.gameId) ?? 0)),
          total,
        };
      });
    },

    async get(reportId) {
      return withSimilarCount(await load(database, reportId));
    },

    async update(actor, reportId, { updatedAt, ...body }) {
      const after = await runInTransaction(database, async (transaction) => {
        const before = await load(transaction, reportId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const now = clock.now();
        const plan = planInboxUpdate(before, body, now);
        if (plan.events.length === 0) {
          return before;
        }
        const closedBy =
          plan.change.status !== undefined && isClosedInboxStatus(plan.change.status)
            ? actor.adminUserId
            : null;
        const saved = await repository.update(
          transaction,
          reportId,
          { ...plan.change, ...(plan.statusChanged ? { resolvedByAdminId: closedBy } : {}) },
          before.updatedAt,
          now,
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await repository.addEvents(transaction, reportId, actor.adminUserId, plan.events, now);
        return load(transaction, reportId);
      });
      return withSimilarCount(after);
    },
  };
}
