/**
 * Database queries for games, their catalogue links, media roles and runtime configuration. Methods that
 * change data take the caller's transaction. Games in the bin are left out unless a method says otherwise.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import {
  type AgeClassification,
  type BuildStatus,
  EXTERNAL_CHECK_ALERT_AFTER,
  type ExternalCheckStatus,
  type GAME_SORT_FIELDS,
  type GameControl,
  type GameExtraHeaders,
  type GameMediaRole,
  type GameOrientation,
  type GameStatus,
  type GameType,
  type IntegrationMethod,
  type MediaKind,
  type MediaStatus,
} from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

/** Builds the worker may still be reading: a game with one is not deleted forever. */
const BUSY_BUILD_STATUSES: readonly BuildStatus[] = ['QUEUED', 'SCANNING', 'PROCESSING'];

export interface DeleteForeverFacts {
  buildIds: string[];
  /** Builds waiting or being processed. */
  busyBuilds: number;
  /** Upload sessions still open: their files may still arrive. */
  openUploads: number;
}

const ASSET_URL_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

const REF_SELECT = { id: true, slug: true, name: true } as const;

async function findDetail(database: Database, gameId: string, withDeleted: boolean) {
  return database.game.findFirst({
    where: { id: gameId, ...(withDeleted ? {} : { deletedAt: null }) },
    include: {
      activeBuild: {
        select: {
          id: true,
          versionNumber: true,
          entryPoint: true,
          detectedGameType: true,
          activatedAt: true,
          status: true,
          filesDeletedAt: true,
        },
      },
      categories: { select: { category: { select: REF_SELECT } } },
      tags: { select: { tag: { select: REF_SELECT } } },
      media: {
        select: { role: true, sortOrder: true, mediaAsset: { select: ASSET_URL_SELECT } },
        orderBy: [{ role: 'asc' }, { sortOrder: 'asc' }],
      },
    },
  });
}

function whereOf(filter: GameListFilter, idsWithBuildStatus: string[] | null) {
  return {
    deletedAt: filter.deleted === 'only' ? { not: null } : null,
    ...(filter.status === undefined ? {} : { status: filter.status }),
    ...(filter.gameType === undefined ? {} : { gameType: filter.gameType }),
    ...(filter.featured === undefined ? {} : { isFeatured: filter.featured }),
    ...(filter.externalCheckFailing === undefined
      ? {}
      : {
          externalCheckFailures: filter.externalCheckFailing
            ? { gte: EXTERNAL_CHECK_ALERT_AFTER }
            : { lt: EXTERNAL_CHECK_ALERT_AFTER },
        }),
    ...(filter.categoryId === undefined
      ? {}
      : { categories: { some: { categoryId: filter.categoryId } } }),
    ...(filter.developer === undefined
      ? {}
      : { developerName: { contains: filter.developer, mode: 'insensitive' as const } }),
    ...(idsWithBuildStatus === null ? {} : { id: { in: idsWithBuildStatus } }),
    ...(filter.q === undefined
      ? {}
      : {
          OR: [
            { title: { contains: filter.q, mode: 'insensitive' as const } },
            { slug: { contains: filter.q, mode: 'insensitive' as const } },
            { gameKey: { contains: filter.q.toLowerCase() } },
          ],
        }),
  };
}

async function findListPage(
  database: Database,
  filter: GameListFilter,
  idsWithBuildStatus: string[] | null,
  window: PageWindow,
) {
  const { field, direction } = filter.sort;
  return database.game.findMany({
    where: whereOf(filter, idsWithBuildStatus),
    include: {
      primaryCategory: { select: REF_SELECT },
      activeBuild: { select: { versionNumber: true } },
      builds: {
        select: { status: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
      },
      media: {
        where: { role: 'ICON' },
        select: { mediaAsset: { select: ASSET_URL_SELECT } },
        take: 1,
      },
    },
    // Drafts have no publish time; they go last whichever way the list is sorted.
    orderBy:
      field === 'publishedAt'
        ? [{ publishedAt: { sort: direction, nulls: 'last' } }, { id: 'asc' }]
        : [{ [field]: direction }, { id: 'asc' }],
    skip: window.skip,
    take: window.take,
  });
}

async function findRuntimeRow(database: Database, gameId: string) {
  return database.gameRuntimeConfig.findUnique({ where: { gameId } });
}

export type GameRow = NonNullable<Awaited<ReturnType<typeof findDetail>>>;
export type GameListRow = Awaited<ReturnType<typeof findListPage>>[number];
export type RuntimeConfigRow = NonNullable<Awaited<ReturnType<typeof findRuntimeRow>>>;

/** The columns a create or `PATCH` writes. */
export interface GameFields {
  title: string;
  slug: string;
  shortDescription: string;
  longDescriptionHtml: string;
  howToPlayHtml: string;
  featuresHtml: string;
  tipsHtml: string;
  additionalContentHtml: string;
  controls: GameControl[];
  integrationMethod: IntegrationMethod;
  gameType: GameType | null;
  primaryCategoryId: string | null;
  developerName: string;
  developerWebsite: string | null;
  publisher: string;
  language: string;
  ageClassification: AgeClassification;
  licenseInfo: string;
  isLicenseConfirmed: boolean;
  isFeatured: boolean;
  isAdsEnabled: boolean;
  supportedDevices: string[];
  releasedAt: Date | null;
  externalUrl: string | null;
  contentUpdatedAt: Date | null;
}

/** The publication columns a status change writes. */
export interface PublicationChange {
  status: GameStatus;
  publishedAt: Date | null;
  scheduledPublishAt: Date | null;
}

/** The external URL check columns (game-pipeline.md section 12). */
export interface ExternalCheckFields {
  externalCheckStatus: ExternalCheckStatus;
  externalCheckReason: string | null;
  externalCheckedAt: Date;
}

export type GameChange = { [Field in keyof GameFields]?: GameFields[Field] | undefined };

export interface GameListFilter {
  q?: string | undefined;
  status?: GameStatus | undefined;
  gameType?: GameType | undefined;
  categoryId?: string | undefined;
  developer?: string | undefined;
  buildStatus?: BuildStatus | undefined;
  /** Featured games only (`true`) or the others (`false`). */
  featured?: boolean | undefined;
  /** Games flagged for failing external URL checks (`true`) or the others (`false`). */
  externalCheckFailing?: boolean | undefined;
  deleted: 'exclude' | 'only';
  sort: { field: (typeof GAME_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface GameMediaLink {
  role: GameMediaRole;
  mediaAssetId: string;
  sortOrder: number;
}

/** Runtime configuration columns, as `PUT …/runtime-config` writes them. */
export interface RuntimeConfigFields {
  aspectRatio: string;
  orientation: GameOrientation;
  isFullscreenAllowed: boolean;
  isDesktopOnly: boolean;
  loadingTimeoutSeconds: number;
  iframePermissions: string[];
  sandboxFlags: string[];
  isCrossOriginIsolated: boolean;
  networkAllowlist: string[];
  extraHeaders: GameExtraHeaders;
  runtimeParameters: Record<string, string>;
  sdkCapabilities: string[];
  minMemoryMb: number | null;
}

export interface GamesRepository {
  findById(
    database: Database,
    gameId: string,
    options?: { withDeleted?: boolean },
  ): Promise<GameRow | null>;
  list(
    database: Database,
    filter: GameListFilter,
    window: PageWindow,
  ): Promise<{ items: GameListRow[]; total: number }>;
  /** Is the slug used by another game that is not in the bin? */
  isSlugTaken(database: Database, slug: string, exceptGameId?: string): Promise<boolean>;
  isGameKeyTaken(database: Database, gameKey: string): Promise<boolean>;
  /** The row stays locked until the transaction ends; `null` when the game does not exist. */
  lock(transaction: Transaction, gameId: string): Promise<boolean>;
  /** `isIndexable` is set only by a duplicate; a new game is indexable (P4-BE-02). */
  create(
    transaction: Transaction,
    game: GameFields & {
      gameKey: string;
      sortOrder: number;
      isIndexable?: boolean;
      /** A game made from a developer submission (P6-BE-11). */
      developerId?: string;
      sourceSubmissionId?: string;
    },
  ): Promise<{ id: string }>;
  /** Writes the change if the game still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    gameId: string,
    change: GameChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Sets a build's engine override (`null`: its detected engine). */
  setBuildEngine(
    transaction: Transaction,
    buildId: string,
    gameTypeOverride: GameType | null,
  ): Promise<void>;
  /** The ids of these categories (or tags) that exist and are not deleted. */
  existingCategoryIds(database: Database, categoryIds: readonly string[]): Promise<string[]>;
  existingTagIds(database: Database, tagIds: readonly string[]): Promise<string[]>;
  replaceCategories(
    transaction: Transaction,
    gameId: string,
    categoryIds: readonly string[],
  ): Promise<void>;
  replaceTags(transaction: Transaction, gameId: string, tagIds: readonly string[]): Promise<void>;
  /**
   * Recounts the public games (published, not in the bin, not disabled) of these categories and tags
   * (database-design.md section 5).
   */
  recountCatalogue(
    transaction: Transaction,
    categoryIds: readonly string[],
    tagIds: readonly string[],
  ): Promise<void>;
  /** The ids, from those given, of games that are not in the bin. */
  existingGameIds(database: Database, gameIds: readonly string[]): Promise<string[]>;
  /** One manual-order save at a time, so two saves cannot interleave. */
  lockOrder(transaction: Transaction): Promise<void>;
  /**
   * The position a new game takes in the manual order: the one every game nobody placed holds (the largest
   * `sort_order`), so it ranks with them, newest first, and not with the placed games. Call it under
   * `lockOrder`. When every game was placed, it is the last placed game's position (P3-BE-02).
   */
  unplacedSortOrder(transaction: Transaction): Promise<number>;
  /**
   * The manual order: the listed games take `sort_order` 0, 1, 2… in list order and every other game
   * (also in the bin) takes the next number, so it comes after them. Rows that already hold their number
   * are not written. `updated_at` is left alone: the order is not part of the edit form.
   */
  setSortOrders(transaction: Transaction, orderedGameIds: readonly string[]): Promise<void>;
  setPublication(
    transaction: Transaction,
    gameId: string,
    change: PublicationChange,
    now: Date,
  ): Promise<void>;
  setDisabled(
    transaction: Transaction,
    gameId: string,
    isDisabled: boolean,
    now: Date,
  ): Promise<void>;
  /** Saves a new external URL with the result of its check. */
  setExternalSource(
    transaction: Transaction,
    gameId: string,
    change: ExternalCheckFields & { externalUrl: string; externalCheckFailures?: number },
    now: Date,
  ): Promise<void>;
  /**
   * Saves a recheck if the game still has `externalUrl` and is not in the bin, and counts the failures in a
   * row (`VALID` sets the count to 0). Answers the new count, or `null` when the game changed meanwhile.
   * `updatedAt` stays: a background check must not make an open edit form stale.
   */
  saveExternalCheck(
    database: Database,
    gameId: string,
    externalUrl: string,
    fields: ExternalCheckFields,
  ): Promise<{ externalCheckFailures: number } | null>;
  /** Published external games with an address, for the daily recheck. */
  findPublishedExternalIds(database: Database): Promise<string[]>;
  /** Scheduled games whose publish time has come, oldest first. Games in the bin are left out. */
  findDueScheduled(database: Database, now: Date, limit: number): Promise<string[]>;
  /** Games moved to the bin before `binnedBefore`, the oldest first (the bin purge, P7-BE-12). */
  findBinnedBefore(database: Database, binnedBefore: Date, limit: number): Promise<string[]>;
  softDelete(transaction: Transaction, gameId: string, now: Date): Promise<void>;
  restore(transaction: Transaction, gameId: string, now: Date): Promise<void>;
  /**
   * Locks the game row whether or not it is in the bin, for the rest of the transaction. `missing` when no
   * such game exists.
   */
  lockForDeleteForever(
    transaction: Transaction,
    gameId: string,
  ): Promise<'missing' | 'in-use' | 'in-bin'>;
  /** What deleting a game forever needs to know: its builds, and the work still running for it. */
  deleteForeverFacts(transaction: Transaction, gameId: string): Promise<DeleteForeverFacts>;
  /** Deletes the game row; its builds, media links, catalogue links and uploads go with it (cascade). */
  deleteForever(transaction: Transaction, gameId: string): Promise<void>;
  mediaAssets(
    database: Database,
    mediaAssetIds: readonly string[],
  ): Promise<Array<{ id: string; kind: MediaKind; status: MediaStatus }>>;
  replaceMedia(
    transaction: Transaction,
    gameId: string,
    links: readonly GameMediaLink[],
  ): Promise<void>;
  findRuntimeConfig(database: Database, gameId: string): Promise<RuntimeConfigRow | null>;
  /** The game's builds that have stored files now or will have: ready, or waiting or being processed. */
  findBuildsWithFiles(database: Database, gameId: string): Promise<string[]>;
  createRuntimeConfig(
    transaction: Transaction,
    gameId: string,
    fields: RuntimeConfigFields,
  ): Promise<void>;
  /** Writes the configuration if it still has the `updatedAt` the caller read. */
  updateRuntimeConfig(
    transaction: Transaction,
    gameId: string,
    fields: RuntimeConfigFields,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
}

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(change: GameChange): Partial<GameFields> {
  const c = change;
  return {
    ...(c.title === undefined ? {} : { title: c.title }),
    ...(c.slug === undefined ? {} : { slug: c.slug }),
    ...(c.shortDescription === undefined ? {} : { shortDescription: c.shortDescription }),
    ...(c.longDescriptionHtml === undefined ? {} : { longDescriptionHtml: c.longDescriptionHtml }),
    ...(c.howToPlayHtml === undefined ? {} : { howToPlayHtml: c.howToPlayHtml }),
    ...(c.featuresHtml === undefined ? {} : { featuresHtml: c.featuresHtml }),
    ...(c.tipsHtml === undefined ? {} : { tipsHtml: c.tipsHtml }),
    ...(c.additionalContentHtml === undefined
      ? {}
      : { additionalContentHtml: c.additionalContentHtml }),
    ...(c.controls === undefined ? {} : { controls: c.controls }),
    ...(c.integrationMethod === undefined ? {} : { integrationMethod: c.integrationMethod }),
    ...(c.gameType === undefined ? {} : { gameType: c.gameType }),
    ...(c.primaryCategoryId === undefined ? {} : { primaryCategoryId: c.primaryCategoryId }),
    ...(c.developerName === undefined ? {} : { developerName: c.developerName }),
    ...(c.developerWebsite === undefined ? {} : { developerWebsite: c.developerWebsite }),
    ...(c.publisher === undefined ? {} : { publisher: c.publisher }),
    ...(c.language === undefined ? {} : { language: c.language }),
    ...(c.ageClassification === undefined ? {} : { ageClassification: c.ageClassification }),
    ...(c.licenseInfo === undefined ? {} : { licenseInfo: c.licenseInfo }),
    ...(c.isLicenseConfirmed === undefined ? {} : { isLicenseConfirmed: c.isLicenseConfirmed }),
    ...(c.isFeatured === undefined ? {} : { isFeatured: c.isFeatured }),
    ...(c.isAdsEnabled === undefined ? {} : { isAdsEnabled: c.isAdsEnabled }),
    ...(c.supportedDevices === undefined ? {} : { supportedDevices: c.supportedDevices }),
    ...(c.releasedAt === undefined ? {} : { releasedAt: c.releasedAt }),
    ...(c.externalUrl === undefined ? {} : { externalUrl: c.externalUrl }),
    ...(c.contentUpdatedAt === undefined ? {} : { contentUpdatedAt: c.contentUpdatedAt }),
  };
}

export function createGamesRepository(): GamesRepository {
  return {
    async findById(database, gameId, { withDeleted = false } = {}) {
      return findDetail(database, gameId, withDeleted);
    },

    async list(database, filter, window) {
      let idsWithBuildStatus: string[] | null = null;
      if (filter.buildStatus !== undefined) {
        // The status of each game's newest build.
        const rows = await database.$queryRaw<Array<{ game_id: string }>>`
          SELECT newest.game_id FROM (
            SELECT DISTINCT ON (game_id) game_id, status FROM game_builds
            ORDER BY game_id, created_at DESC, id DESC
          ) AS newest
          WHERE newest.status = ${filter.buildStatus}::build_status`;
        idsWithBuildStatus = rows.map((row) => row.game_id);
      }
      const [items, total] = await Promise.all([
        findListPage(database, filter, idsWithBuildStatus, window),
        database.game.count({ where: whereOf(filter, idsWithBuildStatus) }),
      ]);
      return { items, total };
    },

    async isSlugTaken(database, slug, exceptGameId) {
      const found = await database.game.findFirst({
        where: {
          slug,
          deletedAt: null,
          ...(exceptGameId === undefined ? {} : { id: { not: exceptGameId } }),
        },
        select: { id: true },
      });
      return found !== null;
    },

    async isGameKeyTaken(database, gameKey) {
      // A submission's preview key shares the preview hosts, so a game never takes one (decision 0028).
      const [game, submission] = await Promise.all([
        database.game.findUnique({ where: { gameKey }, select: { id: true } }),
        database.gameSubmission.findUnique({
          where: { previewKey: gameKey },
          select: { id: true },
        }),
      ]);
      return game !== null || submission !== null;
    },

    async lock(transaction, gameId) {
      const rows = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM games WHERE id = ${gameId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      return rows.length === 1;
    },

    async create(transaction, game) {
      return transaction.game.create({ data: game, select: { id: true } });
    },

    async update(transaction, gameId, change, readUpdatedAt, now) {
      const { count } = await transaction.game.updateMany({
        where: { id: gameId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async setBuildEngine(transaction, buildId, gameTypeOverride) {
      await transaction.gameBuild.update({ where: { id: buildId }, data: { gameTypeOverride } });
    },

    async existingCategoryIds(database, categoryIds) {
      const rows = await database.category.findMany({
        where: { id: { in: [...categoryIds] }, deletedAt: null },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    },

    async existingTagIds(database, tagIds) {
      const rows = await database.tag.findMany({
        where: { id: { in: [...tagIds] }, deletedAt: null },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    },

    async replaceCategories(transaction, gameId, categoryIds) {
      await transaction.gameCategory.deleteMany({ where: { gameId } });
      await transaction.gameCategory.createMany({
        data: categoryIds.map((categoryId) => ({ gameId, categoryId })),
      });
    },

    async replaceTags(transaction, gameId, tagIds) {
      await transaction.gameTag.deleteMany({ where: { gameId } });
      await transaction.gameTag.createMany({ data: tagIds.map((tagId) => ({ gameId, tagId })) });
    },

    async recountCatalogue(transaction, categoryIds, tagIds) {
      if (categoryIds.length > 0) {
        await transaction.$executeRaw`
          UPDATE categories c SET games_count = (
            SELECT count(*) FROM game_categories gc JOIN games g ON g.id = gc.game_id
            WHERE gc.category_id = c.id AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL
            AND NOT g.is_disabled
          )
          WHERE c.id = ANY(${[...categoryIds]}::uuid[])`;
      }
      if (tagIds.length > 0) {
        await transaction.$executeRaw`
          UPDATE tags t SET games_count = (
            SELECT count(*) FROM game_tags gt JOIN games g ON g.id = gt.game_id
            WHERE gt.tag_id = t.id AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL
            AND NOT g.is_disabled
          )
          WHERE t.id = ANY(${[...tagIds]}::uuid[])`;
      }
    },

    async existingGameIds(database, gameIds) {
      const rows = await database.game.findMany({
        where: { id: { in: [...gameIds] }, deletedAt: null },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    },

    async lockOrder(transaction) {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zappyo:games-order'))`;
    },

    async unplacedSortOrder(transaction) {
      const { _max } = await transaction.game.aggregate({ _max: { sortOrder: true } });
      return _max.sortOrder ?? 0;
    },

    async setSortOrders(transaction, orderedGameIds) {
      const ids = [...orderedGameIds];
      await transaction.$executeRaw`
        UPDATE games g SET sort_order = (o.position - 1)::int
        FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS o(id, position)
        WHERE g.id = o.id AND g.sort_order <> (o.position - 1)::int`;
      await transaction.$executeRaw`
        UPDATE games SET sort_order = ${ids.length}
        WHERE sort_order <> ${ids.length} AND NOT (id = ANY(${ids}::uuid[]))`;
    },

    async setPublication(transaction, gameId, change, now) {
      await transaction.game.update({
        where: { id: gameId },
        data: { ...change, updatedAt: now },
      });
    },

    async setDisabled(transaction, gameId, isDisabled, now) {
      await transaction.game.update({
        where: { id: gameId },
        data: { isDisabled, updatedAt: now },
      });
    },

    async setExternalSource(transaction, gameId, change, now) {
      await transaction.game.update({
        where: { id: gameId },
        data: { ...change, updatedAt: now },
      });
    },

    async saveExternalCheck(database, gameId, externalUrl, fields) {
      // Raw SQL: Prisma's `@updatedAt` would move `updated_at` on any update it writes.
      const rows = await database.$queryRaw<Array<{ external_check_failures: number }>>`
        UPDATE games
        SET external_check_status = ${fields.externalCheckStatus}::external_check_status,
            external_check_reason = ${fields.externalCheckReason},
            external_checked_at = ${fields.externalCheckedAt},
            external_check_failures = CASE
              WHEN ${fields.externalCheckStatus} = 'VALID' THEN 0
              ELSE external_check_failures + 1
            END
        WHERE id = ${gameId}::uuid AND external_url = ${externalUrl} AND deleted_at IS NULL
        RETURNING external_check_failures`;
      const [row] = rows;
      return row === undefined ? null : { externalCheckFailures: row.external_check_failures };
    },

    async findPublishedExternalIds(database) {
      const rows = await database.game.findMany({
        where: {
          status: 'PUBLISHED',
          integrationMethod: 'EXTERNAL_URL',
          externalUrl: { not: null },
          deletedAt: null,
        },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    },

    async findDueScheduled(database, now, limit) {
      const rows = await database.game.findMany({
        where: { status: 'SCHEDULED', scheduledPublishAt: { lte: now }, deletedAt: null },
        orderBy: [{ scheduledPublishAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async findBinnedBefore(database, binnedBefore, limit) {
      const rows = await database.game.findMany({
        where: { deletedAt: { lt: binnedBefore } },
        orderBy: [{ deletedAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async softDelete(transaction, gameId, now) {
      await transaction.game.update({
        where: { id: gameId },
        data: { deletedAt: now, updatedAt: now },
      });
    },

    async restore(transaction, gameId, now) {
      await transaction.game.update({
        where: { id: gameId },
        data: { deletedAt: null, updatedAt: now },
      });
    },

    async lockForDeleteForever(transaction, gameId) {
      const rows = await transaction.$queryRaw<Array<{ deleted_at: Date | null }>>`
        SELECT deleted_at FROM games WHERE id = ${gameId}::uuid FOR UPDATE`;
      const [row] = rows;
      if (row === undefined) {
        return 'missing';
      }
      return row.deleted_at === null ? 'in-use' : 'in-bin';
    },

    async deleteForeverFacts(transaction, gameId) {
      const builds = await transaction.gameBuild.findMany({
        where: { gameId },
        select: { id: true, status: true },
        orderBy: { createdAt: 'asc' },
      });
      const openUploads = await transaction.uploadSession.count({
        where: { gameId, status: 'OPEN' },
      });
      return {
        buildIds: builds.map((build) => build.id),
        busyBuilds: builds.filter((build) => BUSY_BUILD_STATUSES.includes(build.status)).length,
        openUploads,
      };
    },

    async deleteForever(transaction, gameId) {
      await transaction.game.delete({ where: { id: gameId } });
    },

    async mediaAssets(database, mediaAssetIds) {
      return database.mediaAsset.findMany({
        where: { id: { in: [...mediaAssetIds] }, deletedAt: null },
        select: { id: true, kind: true, status: true },
      });
    },

    async replaceMedia(transaction, gameId, links) {
      await transaction.gameMedia.deleteMany({ where: { gameId } });
      await transaction.gameMedia.createMany({
        data: links.map((link) => ({ gameId, ...link })),
      });
    },

    async findRuntimeConfig(database, gameId) {
      return findRuntimeRow(database, gameId);
    },

    async findBuildsWithFiles(database, gameId) {
      const builds = await database.gameBuild.findMany({
        where: {
          gameId,
          status: { in: ['READY', 'QUEUED', 'SCANNING', 'PROCESSING'] },
          filesDeletedAt: null,
        },
        select: { id: true },
        orderBy: { versionNumber: 'desc' },
      });
      return builds.map((build) => build.id);
    },

    async createRuntimeConfig(transaction, gameId, fields) {
      await transaction.gameRuntimeConfig.create({ data: { gameId, ...fields } });
    },

    async updateRuntimeConfig(transaction, gameId, fields, readUpdatedAt, now) {
      const { count } = await transaction.gameRuntimeConfig.updateMany({
        where: { gameId, updatedAt: readUpdatedAt },
        data: { ...fields, updatedAt: now },
      });
      return count === 1;
    },
  };
}
