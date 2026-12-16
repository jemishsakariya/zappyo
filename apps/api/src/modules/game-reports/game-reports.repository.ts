/**
 * Database queries for game reports and their history (`game_reports`, `game_report_events`). Methods that
 * change data take the caller's transaction.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import {
  OPEN_INBOX_STATUSES,
  type GAME_REPORT_SORT_FIELDS,
  type GameReportReason,
  type InboxPriority,
  type InboxStatusFilter,
} from '@zappyo/validation';

import { PUBLIC_GAME_WHERE } from '../../common/catalogue/public-games.js';
import type { PageWindow } from '../../common/http/paginate.js';
import {
  INBOX_ADMIN_SELECT,
  inboxEventTime,
  inboxStatusWhere,
  type InboxEventDraft,
  type InboxState,
} from '../../common/inbox/index.js';

export type Database = DatabaseClient | Transaction;

const GAME_SELECT = { id: true, title: true, slug: true, status: true, isDisabled: true } as const;

const DETAIL_INCLUDE = {
  game: { select: GAME_SELECT },
  resolvedByAdmin: { select: INBOX_ADMIN_SELECT },
  events: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    include: { adminUser: { select: INBOX_ADMIN_SELECT } },
  },
};

async function findDetail(database: Database, reportId: string) {
  return database.gameReport.findUnique({ where: { id: reportId }, include: DETAIL_INCLUDE });
}

function whereOf(filter: GameReportFilter) {
  return {
    ...inboxStatusWhere(filter.status),
    ...(filter.gameId === undefined ? {} : { gameId: filter.gameId }),
    ...(filter.reason === undefined ? {} : { reason: filter.reason }),
    ...(filter.priority === undefined ? {} : { priority: filter.priority }),
  };
}

async function findListPage(database: Database, filter: GameReportFilter, window: PageWindow) {
  const { field, direction } = filter.sort;
  return database.gameReport.findMany({
    where: whereOf(filter),
    include: { game: { select: GAME_SELECT } },
    orderBy: [{ [field]: direction }, { createdAt: 'desc' }, { id: 'asc' }],
    skip: window.skip,
    take: window.take,
  });
}

export type GameReportRow = NonNullable<Awaited<ReturnType<typeof findDetail>>>;
export type GameReportListRow = Awaited<ReturnType<typeof findListPage>>[number];

/** The game a visitor may report: one the public can see. */
export interface ReportableGame {
  id: string;
  title: string;
}

export interface NewGameReport {
  gameId: string;
  buildId: string | null;
  reason: GameReportReason;
  message: string;
  reporterEmail: string | null;
  pageUrl: string | null;
  viewport: string | null;
  priority: InboxPriority;
  ipHash: string;
  userAgent: string | null;
}

export interface GameReportFilter {
  gameId?: string | undefined;
  reason?: GameReportReason | undefined;
  status?: InboxStatusFilter | undefined;
  priority?: InboxPriority | undefined;
  sort: { field: (typeof GAME_REPORT_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface GameReportsRepository {
  findReportableGame(database: Database, slug: string): Promise<ReportableGame | null>;
  /** `true` when the build is one of the game's builds. */
  isBuildOfGame(database: Database, buildId: string, gameId: string): Promise<boolean>;
  create(transaction: Transaction, row: NewGameReport): Promise<{ id: string }>;
  findById(database: Database, reportId: string): Promise<GameReportRow | null>;
  list(
    filter: GameReportFilter,
    window: PageWindow,
  ): Promise<{ items: GameReportListRow[]; total: number }>;
  /** Open reports (`NEW`, `IN_PROGRESS`) of each game, by game id; a game with none is left out. */
  countOpenByGame(database: Database, gameIds: readonly string[]): Promise<Map<string, number>>;
  /**
   * Saves the change if the row still has `readUpdatedAt`. `false` when someone changed it first.
   */
  update(
    transaction: Transaction,
    reportId: string,
    change: Partial<InboxState> & { resolvedByAdminId?: string | null },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Adds the events in order: each is one millisecond after the one before. */
  addEvents(
    transaction: Transaction,
    reportId: string,
    adminUserId: string,
    events: readonly InboxEventDraft[],
    now: Date,
  ): Promise<void>;
  /** Reports still open, for the inbox counts. */
  countOpen(database: Database): Promise<number>;
}

export function createGameReportsRepository(database: DatabaseClient): GameReportsRepository {
  return {
    async findReportableGame(client, slug) {
      return client.game.findFirst({
        where: { ...PUBLIC_GAME_WHERE, slug },
        select: { id: true, title: true },
      });
    },

    async isBuildOfGame(client, buildId, gameId) {
      const build = await client.gameBuild.findFirst({
        where: { id: buildId, gameId },
        select: { id: true },
      });
      return build !== null;
    },

    async create(transaction, row) {
      return transaction.gameReport.create({ data: row, select: { id: true } });
    },

    findById: findDetail,

    async list(filter, window) {
      const [items, total] = await Promise.all([
        findListPage(database, filter, window),
        database.gameReport.count({ where: whereOf(filter) }),
      ]);
      return { items, total };
    },

    async countOpenByGame(client, gameIds) {
      if (gameIds.length === 0) {
        return new Map();
      }
      const groups = await client.gameReport.groupBy({
        by: ['gameId'],
        where: { gameId: { in: [...gameIds] }, status: { in: [...OPEN_INBOX_STATUSES] } },
        _count: { _all: true },
      });
      return new Map(groups.map((group) => [group.gameId, group._count._all]));
    },

    async update(transaction, reportId, change, readUpdatedAt, now) {
      const { count } = await transaction.gameReport.updateMany({
        where: { id: reportId, updatedAt: readUpdatedAt },
        data: { ...change, updatedAt: now },
      });
      return count === 1;
    },

    async addEvents(transaction, reportId, adminUserId, events, now) {
      await transaction.gameReportEvent.createMany({
        data: events.map((event, index) => ({
          ...event,
          gameReportId: reportId,
          adminUserId,
          createdAt: inboxEventTime(now, index),
        })),
      });
    },

    async countOpen(client) {
      return client.gameReport.count({ where: inboxStatusWhere('OPEN') });
    },
  };
}
