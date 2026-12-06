/**
 * Games: create, read, list, edit, delete and restore, duplicate, media roles and runtime configuration
 * (kyp/backend/api-design.md, games). Publication, builds, the external URL, bulk actions and manual order
 * are later steps.
 *
 * Rules:
 * - A new game is a `DRAFT` with a permanent random `gameKey` (decision 0013) and a slug from its title.
 *   Slugs are unique among games that are not in the bin (`409 SLUG_TAKEN`).
 * - Edits send the `updatedAt` they loaded; a different one is `409 STALE_UPDATE`.
 * - The primary category must be one of the game's categories; categories and tags must exist.
 * - HTML fields pass through the rich-text sanitiser on create, edit and duplicate.
 * - `games_count` of categories and tags counts published games: it is recounted in the same transaction
 *   whenever a published game changes categories or tags, goes to the bin or comes back.
 * - A duplicate is a new draft with the same fields, categories, tags, media and runtime configuration, but
 *   no builds, a new `gameKey` and a free `…-copy` slug.
 * - Media roles take `READY` assets of a fitting kind (`games.rules.ts`). Runtime configuration is
 *   replaced whole, with its own `updatedAt` (`null` while the game uses the defaults).
 * - Every change is audit-logged in its own transaction.
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import { createSlug } from '@zappyo/utilities';
import {
  GAME_SORT_FIELDS,
  MULTI_ASSET_GAME_MEDIA_ROLES,
  parseSort,
  type AdminGame,
  type AdminGameListItem,
  type CreateGameBody,
  type GameMediaItem,
  type ListGamesQuery,
  type PutGameMediaBody,
  type PutRuntimeConfigBody,
  type RuntimeConfig,
  type UpdateGameBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { toAdminGame, toAdminGameListItem, toRuntimeConfig } from './games.mapper.js';
import type {
  Database,
  GameChange,
  GameMediaLink,
  GameRow,
  GamesRepository,
} from './games.repository.js';
import {
  copySlugCandidates,
  copyTitleOf,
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
  ): Promise<GameMediaItem[]>;
  getRuntimeConfig(gameId: string): Promise<RuntimeConfig>;
  putRuntimeConfig(
    actor: AdminSessionContext,
    gameId: string,
    body: PutRuntimeConfigBody,
    context: RequestContext,
  ): Promise<RuntimeConfig>;
}

export interface GamesServiceDependencies {
  database: DatabaseClient;
  repository: GamesRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This game does not exist.';
const STALE_MESSAGE = 'Someone else changed this game. Reload and try again.';
const SLUG_TAKEN_MESSAGE = 'Another game already uses this slug.';
/** Tries for a free game key; a clash is already one in 10¹⁴. */
const GAME_KEY_ATTEMPTS = 5;
const COPY_SLUG_ATTEMPTS = 20;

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
      const gameKey = generateGameKey();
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
        const { id } = await withSlugCheck(async () =>
          repository.create(transaction, {
            gameKey: await newGameKey(transaction),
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
      return runInTransaction(database, async (transaction) => {
        const before = await loadGame(transaction, gameId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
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
      await runInTransaction(database, async (transaction) => {
        const game = await loadGame(transaction, gameId);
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
      });
    },

    async restore(actor, gameId, context) {
      return runInTransaction(database, async (transaction) => {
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
        return present(await loadGame(transaction, gameId));
      });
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
        const { id } = await withSlugCheck(async () =>
          repository.create(transaction, {
            gameKey: await newGameKey(transaction),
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

    async putMedia(actor, gameId, { items }, context) {
      return runInTransaction(database, async (transaction) => {
        // One media change at a time per game, so two saves cannot both fill a single-image role.
        if (!(await repository.lock(transaction, gameId))) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
        const before = await loadGame(transaction, gameId);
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
        return present(after).media;
      });
    },

    async getRuntimeConfig(gameId) {
      await loadGame(database, gameId);
      return toRuntimeConfig(await repository.findRuntimeConfig(database, gameId));
    },

    async putRuntimeConfig(actor, gameId, { updatedAt, ...values }, context) {
      return runInTransaction(database, async (transaction) => {
        if (!(await repository.lock(transaction, gameId))) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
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
        const before = toRuntimeConfig(current);
        const after = toRuntimeConfig(await repository.findRuntimeConfig(transaction, gameId));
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
        return after;
      });
    },
  };
}
