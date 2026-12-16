/**
 * Collections for admins: list, read, create, change, replace the game list, delete (kyp/backend/api-design.md,
 * collections; decision BE-0016).
 *
 * Rules:
 * - A collection is `DRAFT` (admins only) or `PUBLISHED` (on the website). The first publication sets
 *   `publishedAt`; going back to draft keeps it.
 * - The game list is saved whole, in order. Any game not in the bin may be listed, whatever its status: the
 *   website shows only the public ones, and the editor marks the others. Games in the bin keep their place.
 * - The description is sanitised on save; the cover must be an image in the media library.
 * - Every change checks the `updatedAt` the form loaded and is audit-logged in its own transaction.
 * - Delete is a soft delete, so the slug becomes free again.
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import { createSlug } from '@zappyo/utilities';
import {
  COLLECTION_SORT_FIELDS,
  parseSort,
  publicPaths,
  type AdminCollection,
  type AdminCollectionSummary,
  type CreateCollectionBody,
  type ListCollectionsQuery,
  type ReplaceCollectionGamesBody,
  type UpdateCollectionBody,
} from '@zappyo/validation';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import {
  auditSnapshot,
  toAdminCollection,
  toAdminCollectionSummary,
} from './collections.mapper.js';
import { changePublicPath, releasePath } from '../seo/index.js';
import { tagsForCollectionChange } from './collections.cache-tags.js';
import type { CollectionRow, CollectionsRepository, Database } from './collections.repository.js';

export interface CollectionsService {
  list(query: ListCollectionsQuery): Promise<Page<AdminCollectionSummary>>;
  get(collectionId: string): Promise<AdminCollection>;
  create(
    actor: AdminSessionContext,
    body: CreateCollectionBody,
    context: RequestContext,
  ): Promise<AdminCollection>;
  update(
    actor: AdminSessionContext,
    collectionId: string,
    body: UpdateCollectionBody,
    context: RequestContext,
  ): Promise<AdminCollection>;
  replaceGames(
    actor: AdminSessionContext,
    collectionId: string,
    body: ReplaceCollectionGamesBody,
    context: RequestContext,
  ): Promise<AdminCollection>;
  remove(actor: AdminSessionContext, collectionId: string, context: RequestContext): Promise<void>;
}

export interface CollectionsServiceDependencies {
  database: DatabaseClient;
  repository: CollectionsRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

const NOT_FOUND_MESSAGE = 'This collection does not exist.';
const STALE_MESSAGE = 'Someone else changed this collection. Reload and try again.';

export function createCollectionsService({
  database,
  repository,
  publicUrls,
  sanitizeHtml,
  audit,
  clock,
  cacheInvalidator,
}: CollectionsServiceDependencies): CollectionsService {
  /** Call after the commit: the website's collection pages follow at once. */
  async function refresh(
    before: CollectionRow | null,
    after: CollectionRow | null,
    context: RequestContext,
  ): Promise<void> {
    await cacheInvalidator.invalidate(tagsForCollectionChange(before, after), context);
  }

  async function loadCollection(client: Database, collectionId: string): Promise<CollectionRow> {
    const row = await repository.findById(client, collectionId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  async function loadFull(client: Database, collectionId: string): Promise<AdminCollection> {
    const row = await loadCollection(client, collectionId);
    return toAdminCollection(row, await repository.findGames(client, collectionId), publicUrls);
  }

  /** Loads the collection and refuses an edit made on an older copy. */
  async function loadForChange(
    client: Database,
    collectionId: string,
    loadedUpdatedAt: string,
  ): Promise<CollectionRow> {
    const row = await loadCollection(client, collectionId);
    if (loadedUpdatedAt !== row.updatedAt.toISOString()) {
      throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
    }
    return row;
  }

  /** The cover must be an image in the media library. */
  async function requireCover(client: Database, coverMediaId: string | null | undefined) {
    if (typeof coverMediaId !== 'string') {
      return;
    }
    const found = await repository.existingImageIds(client, [coverMediaId]);
    if (found.length !== 1) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        'The chosen cover is not an image in the media library.',
      );
    }
  }

  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', 'Another collection already uses this slug.');
      }
      throw error;
    }
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            q: query.q,
            status: query.status,
            sort: parseSort(query.sort, COLLECTION_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map((row) => toAdminCollectionSummary(row, publicUrls)), total };
      });
    },

    async get(collectionId) {
      return loadFull(database, collectionId);
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.title);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The title gives no slug. Type a slug with letters or digits.',
        );
      }
      const created = await runInTransaction(database, async (transaction) => {
        await requireCover(transaction, body.coverMediaId);
        await releasePath(transaction, publicPaths.collection(slug));
        const { id } = await withSlugCheck(async () =>
          repository.create(
            transaction,
            {
              slug,
              title: body.title,
              descriptionHtml: sanitizeHtml(body.descriptionHtml),
              coverMediaId: body.coverMediaId,
              status: body.status,
              isIndexable: body.isIndexable,
            },
            body.status === 'PUBLISHED' ? clock.now() : null,
          ),
        );
        const created = await loadCollection(transaction, id);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'collections.created',
            entityType: 'collection',
            entityId: id,
            summary: `Created collection ${created.title}`,
            details: { after: auditSnapshot(created) },
            context,
          },
          transaction,
        );
        return created;
      });
      await refresh(null, created, context);
      return toAdminCollection(created, [], publicUrls);
    },

    async update(actor, collectionId, { updatedAt, descriptionHtml, ...change }, context) {
      const { before, after, result } = await runInTransaction(database, async (transaction) => {
        const before = await loadForChange(transaction, collectionId, updatedAt);
        await requireCover(transaction, change.coverMediaId);
        const now = clock.now();
        const firstPublication = change.status === 'PUBLISHED' && before.publishedAt === null;
        const saved = await withSlugCheck(async () =>
          repository.update(
            transaction,
            collectionId,
            {
              ...change,
              ...(descriptionHtml === undefined
                ? {}
                : { descriptionHtml: sanitizeHtml(descriptionHtml) }),
              ...(firstPublication ? { publishedAt: now } : {}),
            },
            before.updatedAt,
            now,
          ),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadCollection(transaction, collectionId);
        // A published collection leaves a 301 from its old address (P4-BE-03).
        await changePublicPath(transaction, {
          oldPath: publicPaths.collection(before.slug),
          newPath: publicPaths.collection(after.slug),
          wasPublic: before.status === 'PUBLISHED',
        });
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'collections.updated',
            entityType: 'collection',
            entityId: collectionId,
            summary: `Changed collection ${after.title}`,
            details: { before: auditSnapshot(before), after: auditSnapshot(after) },
            context,
          },
          transaction,
        );
        return {
          before,
          after,
          result: toAdminCollection(
            after,
            await repository.findGames(transaction, collectionId),
            publicUrls,
          ),
        };
      });
      await refresh(before, after, context);
      return result;
    },

    async replaceGames(actor, collectionId, { gameIds, updatedAt }, context) {
      const { collection, result } = await runInTransaction(database, async (transaction) => {
        const collection = await loadForChange(transaction, collectionId, updatedAt);
        const existing = await repository.existingGameIds(transaction, gameIds);
        if (existing.length !== gameIds.length) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'Some of the chosen games do not exist or are in the bin. Reload and choose again.',
          );
        }
        const before = await repository.findGames(transaction, collectionId);
        await repository.replaceGames(transaction, collectionId, gameIds);
        // The list is part of the collection: saving it moves `updatedAt`, so an older form is refused.
        const saved = await repository.update(
          transaction,
          collectionId,
          {},
          collection.updatedAt,
          clock.now(),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'collections.games_replaced',
            entityType: 'collection',
            entityId: collectionId,
            summary: `Changed the games of collection ${collection.title}`,
            details: { before: before.map((game) => game.id), after: gameIds },
            context,
          },
          transaction,
        );
        return { collection, result: await loadFull(transaction, collectionId) };
      });
      await refresh(collection, collection, context);
      return result;
    },

    async remove(actor, collectionId, context) {
      const collection = await runInTransaction(database, async (transaction) => {
        const collection = await loadCollection(transaction, collectionId);
        await repository.softDelete(transaction, collectionId, clock.now());
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'collections.deleted',
            entityType: 'collection',
            entityId: collectionId,
            summary: `Deleted collection ${collection.title}`,
            details: { before: auditSnapshot(collection) },
            context,
          },
          transaction,
        );
        return collection;
      });
      await refresh(collection, null, context);
    },
  };
}
