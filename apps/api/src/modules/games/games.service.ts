/**
 * Games: create, read, list, edit, delete and restore, duplicate, media roles and runtime configuration
 * (kyp/backend/api-design.md, games), and publication. The external URL is `external-source.service.ts`;
 * builds are the game-builds module; bulk actions are `games-bulk.service.ts`.
 *
 * Rules:
 * - A new game is a `DRAFT` with a permanent random `gameKey` (decision 0013) and a slug from its title.
 *   Slugs are unique among games that are not in the bin (`409 SLUG_TAKEN`).
 * - Edits send the `updatedAt` they loaded; a different one is `409 STALE_UPDATE`.
 * - The primary category must be one of the game's categories; categories and tags must exist.
 * - HTML fields pass through the rich-text sanitiser on create, edit and duplicate.
 * - `games_count` of categories and tags counts public games (published, not in the bin, not disabled):
 *   it is recounted in the same transaction whenever a published game changes categories or tags, goes to
 *   the bin or comes back, or is disabled or enabled.
 * - A duplicate is a new draft with the same fields, categories, tags, media and runtime configuration, but
 *   no builds, a new `gameKey` and a free `…-copy` slug.
 * - Media roles take `READY` assets of a fitting kind (`games.rules.ts`). A media save is a game edit: it
 *   checks and moves the game's `updatedAt`, and answers the whole game. Runtime configuration is
 *   replaced whole, with its own `updatedAt` (`null` while the game uses the defaults).
 * - Every change is audit-logged in its own transaction.
 * - Publication (P2-BE-21) follows the status table and publish requirements of `games.publish-rules.ts`,
 *   under a lock on the game row, so two publishes at once cannot both pass. Publishing and scheduling
 *   need every requirement (`422 GAME_NOT_READY` with the missing keys) and an enabled game. The scheduled
 *   run (`publishScheduled`, started by the worker) uses the same check: a game that is no longer ready
 *   goes back to `DRAFT`, with an audit entry that says why.
 * - Every change to the status, `isDisabled`, `deletedAt` or the runtime configuration clears the game's
 *   cached game-origin answer after the commit, so its pages follow at once.
 * - Every save of the runtime configuration queues `apply-build-headers` for each build with files, which
 *   brings the stored headers in line with the isolation setting (P2-BE-23).
 * - "Set category" (a bulk action, P2-BE-24) adds a category to a game and makes it the primary one, under
 *   the game row lock, keeping to the 10-category limit (`422 BUSINESS_RULE_FAILED` past it).
 * - "Delete forever" (P2-BE-29) takes only a game in the bin with no build waiting or being processed and
 *   no upload still open. It queues `delete-game-files` first and then deletes the row in the same
 *   transaction: if the job cannot be queued nothing is deleted (`503`), so files are never left behind
 *   without a job to remove them (decision BE-0012).
 * - The manual order (P2-BE-24) ranks the listed games first, in list order; every other game comes after
 *   them. One save at a time; it does not move any game's `updatedAt`.
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { Logger } from 'pino';
import { createSlug } from '@zappyo/utilities';
import {
  APPLY_BUILD_HEADERS,
  DELETE_GAME_FILES,
  GAME_BIN_RETENTION_DAYS,
  publicPaths,
  DISABLE_GAME_ORIGIN,
  GAME_SORT_FIELDS,
  MAX_CATEGORIES_PER_GAME,
  MULTI_ASSET_GAME_MEDIA_ROLES,
  parseSort,
  type AdminGame,
  type AdminGameListItem,
  type CreateGameBody,
  type ListGamesQuery,
  type OrderGamesBody,
  type PutGameMediaBody,
  type GameStatus,
  type GameType,
  type PublishCheck,
  type PutRuntimeConfigBody,
  type RuntimeConfig,
  type PurgedBinnedGames,
  type ScheduledPublishResult,
  type ScheduleGameBody,
  type UpdateGameBody,
} from '@zappyo/validation';

import type { AuditAction, AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../common/errors/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { runGameChange, type GameCacheChange } from '../../common/catalogue/game-cache-tags.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { gameOriginCacheName } from '../game-builds/index.js';
import { changePublicPath, releasePath } from '../seo/index.js';
import { changeKindOf, tagsForGameOrderChange } from './games.cache-tags.js';
import { toAdminGame, toAdminGameListItem, toRuntimeConfig } from './games.mapper.js';
import type {
  Database,
  GameChange,
  GameMediaLink,
  GameRow,
  GamesRepository,
} from './games.repository.js';
import {
  changesPublishedState,
  findMissingPublishRequirements,
  nextStatus,
  type PublicationAction,
  type PublishFacts,
} from './games.publish-rules.js';
import {
  copySlugCandidates,
  copyTitleOf,
  DEFAULT_GAME_KEY_PREFIX,
  generateGameKey,
  isPrimaryCategoryValid,
  mediaKindFitsRole,
} from './games.rules.js';

export interface GamesService {
  list(query: ListGamesQuery): Promise<Page<AdminGameListItem>>;
  get(gameId: string): Promise<AdminGame>;
  create(
    actor: AdminSessionContext,
    body: CreateGameBody,
    context: RequestContext,
  ): Promise<AdminGame>;
  update(
    actor: AdminSessionContext,
    gameId: string,
    body: UpdateGameBody,
    context: RequestContext,
  ): Promise<AdminGame>;
  remove(actor: AdminSessionContext, gameId: string, context: RequestContext): Promise<void>;
  restore(actor: AdminSessionContext, gameId: string, context: RequestContext): Promise<AdminGame>;
  deleteForever(actor: AdminSessionContext, gameId: string, context: RequestContext): Promise<void>;
  /**
   * Deletes forever, with the same rules, the games in the bin for longer than `GAME_BIN_RETENTION_DAYS`
   * (P7-BE-12); run daily by the worker's `purge-soft-deleted`.
   */
  purgeBinned(context: RequestContext): Promise<PurgedBinnedGames>;
  duplicate(
    actor: AdminSessionContext,
    gameId: string,
    context: RequestContext,
  ): Promise<AdminGame>;
  putMedia(
    actor: AdminSessionContext,
    gameId: string,
    body: PutGameMediaBody,
    context: RequestContext,
  ): Promise<AdminGame>;
  getRuntimeConfig(gameId: string): Promise<RuntimeConfig>;
  /** What the game still needs before it can be published. */
  publishCheck(gameId: string): Promise<PublishCheck>;
  /** Submit for review, publish, cancel a schedule, unpublish (hide) or archive. */
  changeStatus(
    actor: AdminSessionContext,
    gameId: string,
    action: Exclude<PublicationAction, 'schedule'>,
    context: RequestContext,
  ): Promise<AdminGame>;
  schedule(
    actor: AdminSessionContext,
    gameId: string,
    body: ScheduleGameBody,
    context: RequestContext,
  ): Promise<AdminGame>;
  /** The emergency switch: `true` stops serving the game at once, `false` undoes it. */
  setDisabled(
    actor: AdminSessionContext,
    gameId: string,
    isDisabled: boolean,
    reason: string,
    context: RequestContext,
  ): Promise<AdminGame>;
  /** Publishes the scheduled games whose time has come; run every minute by the worker. */
  publishScheduled(context: RequestContext): Promise<ScheduledPublishResult>;
  putRuntimeConfig(
    actor: AdminSessionContext,
    gameId: string,
    body: PutRuntimeConfigBody,
    context: RequestContext,
  ): Promise<RuntimeConfig>;
  /** Adds the category to the game (if it is not there) and makes it the primary category. */
  setPrimaryCategory(
    actor: AdminSessionContext,
    gameId: string,
    categoryId: string,
    context: RequestContext,
  ): Promise<void>;
  /** Saves the manual order: the listed games first, in list order, then every other game. */
  reorder(actor: AdminSessionContext, body: OrderGamesBody, context: RequestContext): Promise<void>;
}

export interface GamesServiceDependencies {
  database: DatabaseClient;
  repository: GamesRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cache: Pick<Cache, 'invalidate'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate' | 'combine'>;
  jobs: Pick<JobProducer, 'enqueue'>;
  logger: Logger;
  /** The runtime configuration of a game without its own (the `games.playerDefaults` setting). */
  readRuntimeDefaults: () => Promise<RuntimeConfig>;
  /** The first letter of new game keys (`GAME_KEY_PREFIX`; `g` when left out, decision 0039). */
  gameKeyPrefix?: string;
}

const NOT_FOUND_MESSAGE = 'This game does not exist.';
const STALE_MESSAGE = 'Someone else changed this game. Reload and try again.';
const SLUG_TAKEN_MESSAGE = 'Another game already uses this slug.';
/** Tries for a free game key; a clash is already one in 10¹⁴. */
const GAME_KEY_ATTEMPTS = 5;
const COPY_SLUG_ATTEMPTS = 20;
/** Scheduled games published per run; the rest wait for the next minute. */
const SCHEDULED_BATCH = 50;
/** Binned games deleted forever per daily run; the rest wait for the next day. */
const PURGE_BATCH = 50;
const DAY_MS = 86_400_000;
/**
 * `delete-game-files` is added inside the transaction that deletes the game, so it waits this long: by
 * then the commit has happened (decision BE-0012). A job that still finds the game tries again later.
 */
const DELETE_GAME_FILES_DELAY_MS = 15_000;
const DISABLED_MESSAGE = 'This game is disabled. Enable it before publishing it.';
const NOT_READY_MESSAGE = 'This game is not ready to publish.';
const METHOD_LOCKED_MESSAGE =
  'A published or scheduled game keeps how it is added. Hide it or cancel the schedule first.';
/** While a game is live or about to be, changing how it is added would break its page. */
const METHOD_LOCKED_STATUSES: readonly GameStatus[] = ['PUBLISHED', 'SCHEDULED'];

/**
 * The engine a `gameType` edit gives the game and its active build: the build overrides its detected
 * engine only when the chosen one differs, and no choice (`null`) means the detected one.
 */
export function engineEdit(
  gameType: GameType | null,
  detected: GameType | null,
): { gameType: GameType | null; gameTypeOverride: GameType | null } {
  const chosen = gameType ?? detected;
  return { gameType: chosen, gameTypeOverride: chosen === detected ? null : chosen };
}

/** Why each action is refused when the status table does not allow it. */
const REFUSED_MESSAGES: { readonly [Action in PublicationAction]: string } = {
  submitForReview: 'Only a draft can be sent for review.',
  publish: 'This game is already published.',
  schedule: 'A published game cannot be scheduled. Hide it first.',
  cancelSchedule: 'This game is not scheduled.',
  unpublish: 'Only a published game can be hidden.',
  archive: 'This game is already archived.',
};

const AUDIT_ACTION_OF: { readonly [Action in PublicationAction]: AuditAction } = {
  submitForReview: 'games.submitted_for_review',
  publish: 'games.published',
  schedule: 'games.scheduled',
  cancelSchedule: 'games.schedule_cancelled',
  unpublish: 'games.unpublished',
  archive: 'games.archived',
};

function summaryOf(action: PublicationAction, title: string): string {
  switch (action) {
    case 'submitForReview':
      return `Sent game ${title} for review`;
    case 'publish':
      return `Published game ${title}`;
    case 'schedule':
      return `Scheduled game ${title}`;
    case 'cancelSchedule':
      return `Cancelled the scheduled publish of game ${title}`;
    case 'unpublish':
      return `Hid game ${title}`;
    case 'archive':
      return `Archived game ${title}`;
  }
}

/** The publication state the audit log keeps before and after a status change. */
function publicationOf(row: GameRow): { status: GameStatus; scheduledPublishAt: string | null } {
  return { status: row.status, scheduledPublishAt: row.scheduledPublishAt?.toISOString() ?? null };
}

/** What the publish requirements look at, read from a loaded game. */
function publishFactsOf(row: GameRow, hasRuntimeConfig: boolean): PublishFacts {
  return {
    title: row.title,
    slug: row.slug,
    shortDescription: row.shortDescription,
    longDescriptionHtml: row.longDescriptionHtml,
    primaryCategoryId: row.primaryCategoryId,
    categoryIds: row.categories.map((link) => link.category.id),
    licenseInfo: row.licenseInfo,
    isLicenseConfirmed: row.isLicenseConfirmed,
    readyMediaRoles: row.media
      .filter((item) => item.mediaAsset.status === 'READY')
      .map((item) => item.role),
    integrationMethod: row.integrationMethod,
    activeBuild:
      row.activeBuild === null
        ? null
        : {
            isReady: row.activeBuild.status === 'READY',
            hasFiles: row.activeBuild.filesDeletedAt === null,
          },
    externalUrl: row.externalUrl,
    externalCheckStatus: row.externalCheckStatus,
    supportedDevices: row.supportedDevices,
    hasRuntimeConfig,
  };
}

/** The `PATCH` fields that are page content: changing one moves `contentUpdatedAt`. */
const CONTENT_FIELDS = [
  'title',
  'shortDescription',
  'longDescriptionHtml',
  'howToPlayHtml',
  'featuresHtml',
  'tipsHtml',
  'additionalContentHtml',
  'controls',
] as const;
const HTML_FIELDS = [
  'longDescriptionHtml',
  'howToPlayHtml',
  'featuresHtml',
  'tipsHtml',
  'additionalContentHtml',
] as const;

/** A calendar date (`2026-12-06`) as the midnight-UTC value of a `date` column. */
function dateOf(value: string | null): Date | null {
  return value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

/** What the audit log keeps of a game: everything but the HTML, which is noted by length. */
function auditSnapshot(row: GameRow): Record<string, unknown> {
  return {
    title: row.title,
    slug: row.slug,
    shortDescription: row.shortDescription,
    htmlLengths: Object.fromEntries(HTML_FIELDS.map((field) => [field, row[field].length])),
    integrationMethod: row.integrationMethod,
    gameType: row.gameType,
    primaryCategoryId: row.primaryCategoryId,
    categoryIds: row.categories.map((link) => link.category.id).sort(),
    tagIds: row.tags.map((link) => link.tag.id).sort(),
    developerName: row.developerName,
    developerWebsite: row.developerWebsite,
    publisher: row.publisher,
    language: row.language,
    ageClassification: row.ageClassification,
    licenseInfo: row.licenseInfo,
    isLicenseConfirmed: row.isLicenseConfirmed,
    isFeatured: row.isFeatured,
    isAdsEnabled: row.isAdsEnabled,
    supportedDevices: row.supportedDevices,
    releasedAt: row.releasedAt,
  };
}

/** Keeps the keys whose values differ between two snapshots. */
function changedOnly(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const keys = Object.keys(after).filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  return {
    before: Object.fromEntries(keys.map((key) => [key, before[key]])),
    after: Object.fromEntries(keys.map((key) => [key, after[key]])),
  };
}

export function createGamesService({
  database,
  repository,
  publicUrls,
  sanitizeHtml,
  audit,
  clock,
  cache,
  cacheInvalidator,
  jobs,
  logger,
  readRuntimeDefaults,
  gameKeyPrefix = DEFAULT_GAME_KEY_PREFIX,
}: GamesServiceDependencies): GamesService {
  async function loadGame(
    client: Database,
    gameId: string,
    options?: { withDeleted?: boolean },
  ): Promise<GameRow> {
    const game = await repository.findById(client, gameId, options);
    if (game === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return game;
  }

  /** Runs a write; a unique-slug violation (two saves at once) becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', SLUG_TAKEN_MESSAGE);
      }
      throw error;
    }
  }

  async function requireFreeSlug(
    client: Database,
    slug: string,
    exceptGameId?: string,
  ): Promise<void> {
    if (await repository.isSlugTaken(client, slug, exceptGameId)) {
      throw new ConflictError('SLUG_TAKEN', SLUG_TAKEN_MESSAGE);
    }
  }

  async function newGameKey(client: Database): Promise<string> {
    for (let attempt = 0; attempt < GAME_KEY_ATTEMPTS; attempt += 1) {
      const gameKey = generateGameKey(gameKeyPrefix);
      if (!(await repository.isGameKeyTaken(client, gameKey))) {
        return gameKey;
      }
    }
    throw new Error('No free game key was found.');
  }

  /** Every id must name a category (or tag) that exists. */
  async function requireExisting(
    kind: 'categories' | 'tags',
    ids: readonly string[],
    client: Database,
  ): Promise<void> {
    const found =
      kind === 'categories'
        ? await repository.existingCategoryIds(client, ids)
        : await repository.existingTagIds(client, ids);
    const missing = ids.filter((id) => !found.includes(id));
    if (missing.length > 0) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        kind === 'categories' ? 'Some categories do not exist.' : 'Some tags do not exist.',
        { [kind === 'categories' ? 'categoryIds' : 'tagIds']: missing },
      );
    }
  }

  function present(row: GameRow): AdminGame {
    return toAdminGame(row, publicUrls);
  }

  /** Call after the commit: the game's pages follow its new state at once (game-pipeline.md section 10). */
  async function refreshGameOrigin(gameKey: string): Promise<void> {
    await cache.invalidate([gameOriginCacheName(gameKey)]);
  }

  /** A change to games, with the website refresh after the commit (`runGameChange`). */
  async function changeGames<Result>(
    gameIds: readonly string[],
    change: GameCacheChange,
    context: RequestContext,
    work: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> {
    return runGameChange({ database, cacheInvalidator }, gameIds, change, context, work);
  }

  async function missingRequirementsOf(client: Database, game: GameRow) {
    const hasRuntimeConfig = (await repository.findRuntimeConfig(client, game.id)) !== null;
    return findMissingPublishRequirements(publishFactsOf(game, hasRuntimeConfig));
  }

  /**
   * Queues `apply-build-headers` for each build with files after every save of the runtime configuration:
   * the stored files carry the isolation setting (kyp/backend/game-pipeline.md section 14). The job only
   * reads the headers of files that already match, so a save that changed nothing costs little. The setting
   * is saved either way; a job that could not be queued is logged, and saving again queues it.
   */
  async function queueHeaderRewrites(buildIds: readonly string[], context: RequestContext) {
    for (const buildId of buildIds) {
      try {
        await jobs.enqueue(
          APPLY_BUILD_HEADERS,
          { buildId },
          { requestId: context.requestId, replaceFinished: true },
        );
      } catch (error) {
        logger.error({ err: error, buildId }, 'apply-build-headers could not be queued');
      }
    }
  }

  /** Locks the game row for the rest of the transaction and loads it. */
  async function lockAndLoad(transaction: Transaction, gameId: string): Promise<GameRow> {
    if (!(await repository.lock(transaction, gameId))) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return loadGame(transaction, gameId);
  }

  /**
   * Writes a new status, keeps the catalogue counts right and records the change. `publishedAt` keeps the
   * first publish time, so a hidden game published again is not shown as new.
   */
  async function applyStatus(
    transaction: Transaction,
    game: GameRow,
    move: {
      to: GameStatus;
      action: PublicationAction;
      publishAt: Date | null;
      adminUserId: string | null;
      summary: string;
      extraDetails?: Record<string, unknown>;
    },
    context: RequestContext,
  ): Promise<GameRow> {
    const now = clock.now();
    await repository.setPublication(
      transaction,
      game.id,
      {
        status: move.to,
        publishedAt: move.to === 'PUBLISHED' ? (game.publishedAt ?? now) : game.publishedAt,
        scheduledPublishAt: move.to === 'SCHEDULED' ? move.publishAt : null,
      },
      now,
    );
    if (changesPublishedState(game.status, move.to)) {
      await repository.recountCatalogue(
        transaction,
        game.categories.map((link) => link.category.id),
        game.tags.map((link) => link.tag.id),
      );
    }
    const after = await loadGame(transaction, game.id);
    await audit.record(
      {
        adminUserId: move.adminUserId,
        action: AUDIT_ACTION_OF[move.action],
        entityType: 'game',
        entityId: game.id,
        summary: move.summary,
        details: {
          before: publicationOf(game),
          after: publicationOf(after),
          ...move.extraDetails,
        },
        context,
      },
      transaction,
    );
    return after;
  }

  /** One admin status change, under the game row lock. */
  async function transition(
    actor: AdminSessionContext,
    gameId: string,
    action: PublicationAction,
    publishAt: Date | null,
    context: RequestContext,
  ): Promise<AdminGame> {
    const after = await changeGames([gameId], 'listing', context, async (transaction) => {
      const game = await lockAndLoad(transaction, gameId);
      const to = nextStatus(action, game.status);
      if (to === null) {
        throw new ConflictError('INVALID_STATE_TRANSITION', REFUSED_MESSAGES[action]);
      }
      if (to === 'PUBLISHED' || to === 'SCHEDULED') {
        if (game.isDisabled) {
          throw new ConflictError('INVALID_STATE_TRANSITION', DISABLED_MESSAGE);
        }
        const missing = await missingRequirementsOf(transaction, game);
        if (missing.length > 0) {
          throw new BusinessRuleError('GAME_NOT_READY', NOT_READY_MESSAGE, {
            isReady: false,
            missing,
          });
        }
      }
      return applyStatus(
        transaction,
        game,
        {
          to,
          action,
          publishAt,
          adminUserId: actor.adminUserId,
          summary: summaryOf(action, game.title),
        },
        context,
      );
    });
    await refreshGameOrigin(after.gameKey);
    return present(after);
  }

  /**
   * Publishes one due scheduled game with the same checks as the publish button, or sends it back to
   * `DRAFT` when it is no longer ready. `null`: someone changed it first, nothing to do.
   */
  async function publishIfDue(
    gameId: string,
    now: Date,
    context: RequestContext,
  ): Promise<{ gameKey: string; published: boolean } | null> {
    return changeGames([gameId], 'listing', context, async (transaction) => {
      if (!(await repository.lock(transaction, gameId))) {
        return null;
      }
      const game = await loadGame(transaction, gameId);
      if (
        game.status !== 'SCHEDULED' ||
        game.scheduledPublishAt === null ||
        game.scheduledPublishAt > now
      ) {
        return null;
      }
      const missing = await missingRequirementsOf(transaction, game);
      if (missing.length === 0 && !game.isDisabled) {
        await applyStatus(
          transaction,
          game,
          {
            to: 'PUBLISHED',
            action: 'publish',
            publishAt: null,
            adminUserId: null,
            summary: `Published game ${game.title} as scheduled`,
            extraDetails: { scheduled: true },
          },
          context,
        );
        return { gameKey: game.gameKey, published: true };
      }
      await applyStatus(
        transaction,
        game,
        {
          to: 'DRAFT',
          action: 'cancelSchedule',
          publishAt: null,
          adminUserId: null,
          summary: `The scheduled publish of game ${game.title} was skipped: ${
            game.isDisabled ? 'it is disabled' : 'it is not ready'
          }`,
          extraDetails: { scheduled: true, isDisabled: game.isDisabled, missing },
        },
        context,
      );
      return { gameKey: game.gameKey, published: false };
    });
  }

  /**
   * Deletes a game in the bin forever (P2-BE-29, decision BE-0012): `delete-game-files` is queued first, then
   * the row goes with its builds and links. `actor` is `null` for the bin purge, which also passes
   * `binnedBefore`: a game binned again since then is kept.
   */
  async function deleteGameForever(
    actor: AdminSessionContext | null,
    gameId: string,
    context: RequestContext,
    binnedBefore?: Date,
  ): Promise<void> {
    const gameKey = await runInTransaction(database, async (transaction) => {
      const state = await repository.lockForDeleteForever(transaction, gameId);
      if (state === 'missing') {
        throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
      }
      if (state === 'in-use') {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'Only a game in the bin can be deleted forever. Move it to the bin first.',
        );
      }
      const game = await loadGame(transaction, gameId, { withDeleted: true });
      // The purge checks again under the lock: the game may have been restored and binned again.
      if (
        binnedBefore !== undefined &&
        (game.deletedAt === null || game.deletedAt >= binnedBefore)
      ) {
        throw new ConflictError('INVALID_STATE_TRANSITION', 'This game was binned again recently.');
      }
      const facts = await repository.deleteForeverFacts(transaction, gameId);
      if (facts.busyBuilds > 0 || facts.openUploads > 0) {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'A build of this game is still uploading or being processed. Wait for it to end, then try again.',
        );
      }
      try {
        await jobs.enqueue(
          DELETE_GAME_FILES,
          { gameId, gameKey: game.gameKey, buildIds: facts.buildIds },
          {
            requestId: context.requestId,
            replaceFinished: true,
            delayMs: DELETE_GAME_FILES_DELAY_MS,
          },
        );
      } catch (error) {
        logger.error({ err: error, gameId }, 'delete-game-files could not be queued');
        throw new ServiceUnavailableError(
          'SERVICE_UNAVAILABLE',
          'The game could not be deleted right now. Nothing was changed. Try again in a moment.',
        );
      }
      await repository.deleteForever(transaction, gameId);
      await audit.record(
        {
          adminUserId: actor?.adminUserId ?? null,
          action: 'games.deleted_forever',
          entityType: 'game',
          entityId: gameId,
          summary:
            actor === null
              ? `Deleted game ${game.title} forever after ${GAME_BIN_RETENTION_DAYS} days in the bin`
              : `Deleted game ${game.title} forever`,
          details: {
            before: {
              title: game.title,
              slug: game.slug,
              gameKey: game.gameKey,
              status: game.status,
              builds: facts.buildIds.length,
            },
          },
          context,
        },
        transaction,
      );
      return game.gameKey;
    });
    await refreshGameOrigin(gameKey);
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          database,
          {
            q: query.q,
            status: query.status,
            gameType: query.gameType,
            categoryId: query.categoryId,
            developer: query.developer,
            buildStatus: query.buildStatus,
            featured: query.featured === undefined ? undefined : query.featured === 'true',
            externalCheckFailing:
              query.externalCheckFailing === undefined
                ? undefined
                : query.externalCheckFailing === 'true',
            deleted: query.deleted,
            sort: parseSort(query.sort, GAME_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map((item) => toAdminGameListItem(item, publicUrls)), total };
      });
    },

    async get(gameId) {
      return present(await loadGame(database, gameId, { withDeleted: true }));
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.title);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The title gives no slug. Type a slug with letters or digits.',
        );
      }
      return runInTransaction(database, async (transaction) => {
        await requireFreeSlug(transaction, slug);
        await releasePath(transaction, publicPaths.game(slug));
        await repository.lockOrder(transaction);
        const sortOrder = await repository.unplacedSortOrder(transaction);
        const { id } = await withSlugCheck(async () =>
          repository.create(transaction, {
            gameKey: await newGameKey(transaction),
            sortOrder,
            title: body.title,
            slug,
            integrationMethod: body.integrationMethod,
            shortDescription: '',
            longDescriptionHtml: '',
            howToPlayHtml: '',
            featuresHtml: '',
            tipsHtml: '',
            additionalContentHtml: '',
            controls: [],
            gameType: null,
            primaryCategoryId: null,
            developerName: '',
            developerWebsite: null,
            publisher: '',
            language: 'en',
            ageClassification: 'ALL_AGES',
            licenseInfo: '',
            isLicenseConfirmed: false,
            isFeatured: false,
            isAdsEnabled: true,
            supportedDevices: [],
            releasedAt: null,
            externalUrl: null,
            contentUpdatedAt: null,
          }),
        );
        const created = await loadGame(transaction, id);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.created',
            entityType: 'game',
            entityId: id,
            summary: `Created game ${created.title}`,
            details: { after: { ...auditSnapshot(created), gameKey: created.gameKey } },
            context,
          },
          transaction,
        );
        return present(created);
      });
    },

    async update(actor, gameId, body, context) {
      const { updatedAt, categoryIds, tagIds, releasedAt, ...fields } = body;
      return changeGames([gameId], changeKindOf(body), context, async (transaction) => {
        // An engine edit also writes the active build, so it waits for an activation in progress.
        const before =
          fields.gameType === undefined
            ? await loadGame(transaction, gameId)
            : await lockAndLoad(transaction, gameId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        if (
          fields.integrationMethod !== undefined &&
          fields.integrationMethod !== before.integrationMethod &&
          METHOD_LOCKED_STATUSES.includes(before.status)
        ) {
          throw new ConflictError('INVALID_STATE_TRANSITION', METHOD_LOCKED_MESSAGE);
        }
        const engine =
          fields.gameType === undefined || before.activeBuild === null
            ? null
            : engineEdit(fields.gameType, before.activeBuild.detectedGameType);
        const oldCategoryIds = before.categories.map((link) => link.category.id);
        const oldTagIds = before.tags.map((link) => link.tag.id);
        const newCategoryIds = categoryIds ?? oldCategoryIds;
        const newPrimaryId =
          fields.primaryCategoryId === undefined
            ? before.primaryCategoryId
            : fields.primaryCategoryId;
        if (!isPrimaryCategoryValid(newPrimaryId, newCategoryIds)) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'The primary category must be one of the game’s categories.',
            { primaryCategoryId: newPrimaryId },
          );
        }
        if (categoryIds !== undefined) {
          await requireExisting('categories', categoryIds, transaction);
        }
        if (tagIds !== undefined) {
          await requireExisting('tags', tagIds, transaction);
        }
        if (fields.slug !== undefined && fields.slug !== before.slug) {
          await requireFreeSlug(transaction, fields.slug, gameId);
        }

        const now = clock.now();
        const change: GameChange = {
          ...fields,
          ...Object.fromEntries(
            HTML_FIELDS.flatMap((field) => {
              const value = fields[field];
              return value === undefined ? [] : [[field, sanitizeHtml(value)]];
            }),
          ),
          ...(releasedAt === undefined ? {} : { releasedAt: dateOf(releasedAt) }),
          ...(engine === null ? {} : { gameType: engine.gameType }),
          ...(CONTENT_FIELDS.some((field) => fields[field] !== undefined)
            ? { contentUpdatedAt: now }
            : {}),
        };
        const saved = await withSlugCheck(async () =>
          repository.update(transaction, gameId, change, before.updatedAt, now),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        if (fields.slug !== undefined) {
          // A game that has been published leaves a 301 from its old address (P4-BE-03).
          await changePublicPath(transaction, {
            oldPath: publicPaths.game(before.slug),
            newPath: publicPaths.game(fields.slug),
            wasPublic: before.publishedAt !== null,
          });
        }
        if (engine !== null && before.activeBuild !== null) {
          await repository.setBuildEngine(
            transaction,
            before.activeBuild.id,
            engine.gameTypeOverride,
          );
        }
        if (categoryIds !== undefined) {
          await repository.replaceCategories(transaction, gameId, categoryIds);
        }
        if (tagIds !== undefined) {
          await repository.replaceTags(transaction, gameId, tagIds);
        }
        if (before.status === 'PUBLISHED' && (categoryIds !== undefined || tagIds !== undefined)) {
          await repository.recountCatalogue(
            transaction,
            [...new Set([...oldCategoryIds, ...newCategoryIds])],
            [...new Set([...oldTagIds, ...(tagIds ?? oldTagIds)])],
          );
        }
        const after = await loadGame(transaction, gameId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.updated',
            entityType: 'game',
            entityId: gameId,
            summary: `Changed game ${after.title}`,
            details: changedOnly(auditSnapshot(before), auditSnapshot(after)),
            context,
          },
          transaction,
        );
        return present(after);
      });
    },

    async remove(actor, gameId, context) {
      const gameKey = await changeGames([gameId], 'listing', context, async (transaction) => {
        // The lock orders this with activate, publish and the build routes, which take it too.
        const game = await lockAndLoad(transaction, gameId);
        await repository.softDelete(transaction, gameId, clock.now());
        if (game.status === 'PUBLISHED') {
          await repository.recountCatalogue(
            transaction,
            game.categories.map((link) => link.category.id),
            game.tags.map((link) => link.tag.id),
          );
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.deleted',
            entityType: 'game',
            entityId: gameId,
            summary: `Moved game ${game.title} to the bin`,
            details: { before: { title: game.title, slug: game.slug, status: game.status } },
            context,
          },
          transaction,
        );
        return game.gameKey;
      });
      await refreshGameOrigin(gameKey);
    },

    async setPrimaryCategory(actor, gameId, categoryId, context) {
      await changeGames([gameId], 'listing', context, async (transaction) => {
        const before = await lockAndLoad(transaction, gameId);
        if (before.primaryCategoryId === categoryId) {
          return;
        }
        const oldCategoryIds = before.categories.map((link) => link.category.id);
        const isNewCategory = !oldCategoryIds.includes(categoryId);
        if (isNewCategory && oldCategoryIds.length >= MAX_CATEGORIES_PER_GAME) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            `This game already has ${MAX_CATEGORIES_PER_GAME} categories. Remove one first.`,
            { maxCategories: MAX_CATEGORIES_PER_GAME },
          );
        }
        await requireExisting('categories', [categoryId], transaction);
        const now = clock.now();
        await repository.update(
          transaction,
          gameId,
          { primaryCategoryId: categoryId },
          before.updatedAt,
          now,
        );
        if (isNewCategory) {
          await repository.replaceCategories(transaction, gameId, [...oldCategoryIds, categoryId]);
          if (before.status === 'PUBLISHED') {
            await repository.recountCatalogue(transaction, [categoryId], []);
          }
        }
        const after = await loadGame(transaction, gameId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.updated',
            entityType: 'game',
            entityId: gameId,
            summary: `Changed game ${after.title}`,
            details: changedOnly(auditSnapshot(before), auditSnapshot(after)),
            context,
          },
          transaction,
        );
      });
    },

    async reorder(actor, { orderedGameIds }, context) {
      await runInTransaction(database, async (transaction) => {
        await repository.lockOrder(transaction);
        const found = await repository.existingGameIds(transaction, orderedGameIds);
        const missing = orderedGameIds.filter((id) => !found.includes(id));
        if (missing.length > 0) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'Some games do not exist or are in the bin.',
            { orderedGameIds: missing },
          );
        }
        await repository.setSortOrders(transaction, orderedGameIds);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.reordered',
            entityType: 'game',
            entityId: null,
            summary: `Changed the manual order of games (${orderedGameIds.length} placed first)`,
            details: { orderedGameIds },
            context,
          },
          transaction,
        );
      });
      await cacheInvalidator.invalidate(tagsForGameOrderChange(), context);
    },

    async restore(actor, gameId, context) {
      const restored = await changeGames([gameId], 'listing', context, async (transaction) => {
        const game = await loadGame(transaction, gameId, { withDeleted: true });
        if (game.deletedAt === null) {
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This game is not in the bin.');
        }
        if (await repository.isSlugTaken(transaction, game.slug, gameId)) {
          throw new ConflictError(
            'SLUG_TAKEN',
            'Another game now uses this slug. Change that game’s slug first.',
          );
        }
        await withSlugCheck(async () => repository.restore(transaction, gameId, clock.now()));
        await releasePath(transaction, publicPaths.game(game.slug));
        if (game.status === 'PUBLISHED') {
          await repository.recountCatalogue(
            transaction,
            game.categories.map((link) => link.category.id),
            game.tags.map((link) => link.tag.id),
          );
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.restored',
            entityType: 'game',
            entityId: gameId,
            summary: `Restored game ${game.title} from the bin`,
            details: { after: { title: game.title, slug: game.slug, status: game.status } },
            context,
          },
          transaction,
        );
        return loadGame(transaction, gameId);
      });
      await refreshGameOrigin(restored.gameKey);
      return present(restored);
    },

    async deleteForever(actor, gameId, context) {
      await deleteGameForever(actor, gameId, context);
    },

    async purgeBinned(context) {
      const binnedBefore = new Date(clock.now().getTime() - GAME_BIN_RETENTION_DAYS * DAY_MS);
      const result: PurgedBinnedGames = { deleted: [], skipped: [] };
      for (const gameId of await repository.findBinnedBefore(database, binnedBefore, PURGE_BATCH)) {
        try {
          await deleteGameForever(null, gameId, context, binnedBefore);
          result.deleted.push(gameId);
        } catch (error) {
          // Restored, binned again, still busy, or the queue was down: the next daily run tries again.
          if (error instanceof ConflictError || error instanceof ServiceUnavailableError) {
            logger.info({ gameId, reason: error.message }, 'binned game kept by the purge');
            result.skipped.push(gameId);
          } else if (!(error instanceof NotFoundError)) {
            throw error;
          }
        }
      }
      return result;
    },

    async duplicate(actor, gameId, context) {
      return runInTransaction(database, async (transaction) => {
        const source = await loadGame(transaction, gameId);
        let slug: string | null = null;
        for (const candidate of copySlugCandidates(source.slug, COPY_SLUG_ATTEMPTS)) {
          if (!(await repository.isSlugTaken(transaction, candidate))) {
            slug = candidate;
            break;
          }
        }
        if (slug === null) {
          throw new ConflictError('SLUG_TAKEN', 'Too many copies of this game already exist.');
        }
        await releasePath(transaction, publicPaths.game(slug));
        await repository.lockOrder(transaction);
        const sortOrder = await repository.unplacedSortOrder(transaction);
        const { id } = await withSlugCheck(async () =>
          repository.create(transaction, {
            gameKey: await newGameKey(transaction),
            sortOrder,
            title: copyTitleOf(source.title),
            slug,
            shortDescription: source.shortDescription,
            longDescriptionHtml: sanitizeHtml(source.longDescriptionHtml),
            howToPlayHtml: sanitizeHtml(source.howToPlayHtml),
            featuresHtml: sanitizeHtml(source.featuresHtml),
            tipsHtml: sanitizeHtml(source.tipsHtml),
            additionalContentHtml: sanitizeHtml(source.additionalContentHtml),
            controls: toAdminGame(source, publicUrls).controls,
            integrationMethod: source.integrationMethod,
            gameType: source.gameType,
            primaryCategoryId: source.primaryCategoryId,
            developerName: source.developerName,
            developerWebsite: source.developerWebsite,
            publisher: source.publisher,
            language: source.language,
            ageClassification: source.ageClassification,
            licenseInfo: source.licenseInfo,
            isLicenseConfirmed: source.isLicenseConfirmed,
            isFeatured: false,
            isAdsEnabled: source.isAdsEnabled,
            supportedDevices: source.supportedDevices,
            releasedAt: source.releasedAt,
            // The address is copied; its check runs again when the copy is saved (P2-BE-22).
            externalUrl: source.externalUrl,
            contentUpdatedAt: null,
            // The index switch is copied; the SEO overrides are not (a copy needs its own words).
            isIndexable: source.isIndexable,
          }),
        );
        await repository.replaceCategories(
          transaction,
          id,
          source.categories.map((link) => link.category.id),
        );
        await repository.replaceTags(
          transaction,
          id,
          source.tags.map((link) => link.tag.id),
        );
        await repository.replaceMedia(
          transaction,
          id,
          source.media.map((item) => ({
            role: item.role,
            mediaAssetId: item.mediaAsset.id,
            sortOrder: item.sortOrder,
          })),
        );
        const config = await repository.findRuntimeConfig(transaction, gameId);
        if (config !== null) {
          const { updatedAt: _updatedAt, ...values } = toRuntimeConfig(config);
          await repository.createRuntimeConfig(transaction, id, values);
        }
        const copy = await loadGame(transaction, id);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.duplicated',
            entityType: 'game',
            entityId: id,
            summary: `Copied game ${source.title}`,
            details: {
              sourceGameId: gameId,
              after: { ...auditSnapshot(copy), gameKey: copy.gameKey },
            },
            context,
          },
          transaction,
        );
        return present(copy);
      });
    },

    async putMedia(actor, gameId, { items, updatedAt }, context) {
      return changeGames([gameId], 'listing', context, async (transaction) => {
        // One media change at a time per game, so two saves cannot both fill a single-image role.
        if (!(await repository.lock(transaction, gameId))) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
        const before = await loadGame(transaction, gameId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const ids = [...new Set(items.map((item) => item.mediaAssetId))];
        const assets = new Map(
          (await repository.mediaAssets(transaction, ids)).map((asset) => [asset.id, asset]),
        );
        const missing = ids.filter((id) => !assets.has(id));
        if (missing.length > 0) {
          throw new ValidationError('VALIDATION_ERROR', 'Some media files do not exist.', {
            mediaAssetIds: missing,
          });
        }
        const unfit = items.filter((item) => {
          const asset = assets.get(item.mediaAssetId);
          return (
            asset === undefined ||
            asset.status !== 'READY' ||
            !mediaKindFitsRole(item.role, asset.kind)
          );
        });
        if (unfit.length > 0) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            'Some files are not ready or do not fit their role (the preview takes a GIF, the other roles a still image).',
            { items: unfit },
          );
        }
        let screenshotOrder = 0;
        const links: GameMediaLink[] = items.map((item) => ({
          role: item.role,
          mediaAssetId: item.mediaAssetId,
          sortOrder: MULTI_ASSET_GAME_MEDIA_ROLES.some((role) => role === item.role)
            ? screenshotOrder++
            : 0,
        }));
        await repository.replaceMedia(transaction, gameId, links);
        // The row is locked and its `updatedAt` checked above, so this write always lands.
        await repository.update(transaction, gameId, {}, before.updatedAt, clock.now());
        const after = await loadGame(transaction, gameId);
        const roles = (row: GameRow): Array<{ role: string; mediaAssetId: string }> =>
          row.media.map((item) => ({ role: item.role, mediaAssetId: item.mediaAsset.id }));
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'games.media_updated',
            entityType: 'game',
            entityId: gameId,
            summary: `Changed the media of game ${after.title}`,
            details: { before: { media: roles(before) }, after: { media: roles(after) } },
            context,
          },
          transaction,
        );
        return present(after);
      });
    },

    async getRuntimeConfig(gameId) {
      await loadGame(database, gameId);
      return toRuntimeConfig(
        await repository.findRuntimeConfig(database, gameId),
        await readRuntimeDefaults(),
      );
    },

    async putRuntimeConfig(actor, gameId, { updatedAt, ...values }, context) {
      // Read before the transaction: the audit entry's "before" of a game that used the defaults.
      const defaults = await readRuntimeDefaults();
      const { gameKey, config, rewrite } = await changeGames(
        [gameId],
        'page',
        context,
        async (transaction) => {
          const { gameKey: key } = await lockAndLoad(transaction, gameId);
          const current = await repository.findRuntimeConfig(transaction, gameId);
          const loadedAt = current === null ? null : current.updatedAt.toISOString();
          if (updatedAt !== loadedAt) {
            throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
          }
          if (current === null) {
            await repository.createRuntimeConfig(transaction, gameId, values);
          } else if (
            !(await repository.updateRuntimeConfig(
              transaction,
              gameId,
              values,
              current.updatedAt,
              clock.now(),
            ))
          ) {
            throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
          }
          const before = toRuntimeConfig(current, defaults);
          const after = toRuntimeConfig(
            await repository.findRuntimeConfig(transaction, gameId),
            defaults,
          );
          const { updatedAt: _before, ...beforeValues } = before;
          const { updatedAt: _after, ...afterValues } = after;
          await audit.record(
            {
              adminUserId: actor.adminUserId,
              action: 'games.runtime_config_updated',
              entityType: 'game',
              entityId: gameId,
              summary: 'Changed the runtime configuration of a game',
              details: changedOnly(beforeValues, afterValues),
              context,
            },
            transaction,
          );
          return {
            gameKey: key,
            config: after,
            rewrite: await repository.findBuildsWithFiles(transaction, gameId),
          };
        },
      );
      // The game's headers come from this configuration.
      await refreshGameOrigin(gameKey);
      await queueHeaderRewrites(rewrite, context);
      return config;
    },

    async publishCheck(gameId) {
      const game = await loadGame(database, gameId);
      const missing = await missingRequirementsOf(database, game);
      return { isReady: missing.length === 0, missing };
    },

    async changeStatus(actor, gameId, action, context) {
      return transition(actor, gameId, action, null, context);
    },

    async schedule(actor, gameId, { publishAt }, context) {
      const time = new Date(publishAt);
      if (time.getTime() <= clock.now().getTime()) {
        throw new ValidationError('VALIDATION_ERROR', 'Choose a time in the future.', {
          publishAt,
        });
      }
      return transition(actor, gameId, 'schedule', time, context);
    },

    async setDisabled(actor, gameId, isDisabled, reason, context) {
      const after = await changeGames([gameId], 'listing', context, async (transaction) => {
        const game = await lockAndLoad(transaction, gameId);
        if (game.isDisabled === isDisabled) {
          throw new ConflictError(
            'INVALID_STATE_TRANSITION',
            isDisabled ? 'This game is already disabled.' : 'This game is not disabled.',
          );
        }
        await repository.setDisabled(transaction, gameId, isDisabled, clock.now());
        if (game.status === 'PUBLISHED') {
          await repository.recountCatalogue(
            transaction,
            game.categories.map((link) => link.category.id),
            game.tags.map((link) => link.tag.id),
          );
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: isDisabled ? 'games.disabled' : 'games.enabled',
            entityType: 'game',
            entityId: gameId,
            summary: `${isDisabled ? 'Disabled' : 'Enabled'} game ${game.title}`,
            details: { reason, before: { isDisabled: !isDisabled }, after: { isDisabled } },
            context,
          },
          transaction,
        );
        return loadGame(transaction, gameId);
      });
      await refreshGameOrigin(after.gameKey);
      if (isDisabled) {
        // The game is already refused everywhere; the job only clears copies a CDN may still hold.
        try {
          await jobs.enqueue(
            DISABLE_GAME_ORIGIN,
            { gameId },
            { requestId: context.requestId, replaceFinished: true },
          );
        } catch (error) {
          logger.warn({ err: error, gameId }, 'disable-game-origin could not be queued');
        }
      }
      return present(after);
    },

    async publishScheduled(context) {
      const now = clock.now();
      const result: ScheduledPublishResult = { published: [], skipped: [] };
      // One website refresh for the whole run.
      await cacheInvalidator.combine(async () => {
        for (const gameId of await repository.findDueScheduled(database, now, SCHEDULED_BATCH)) {
          const outcome = await publishIfDue(gameId, now, context);
          if (outcome !== null) {
            await refreshGameOrigin(outcome.gameKey);
            (outcome.published ? result.published : result.skipped).push(gameId);
          }
        }
      }, context);
      return result;
    },
  };
}
