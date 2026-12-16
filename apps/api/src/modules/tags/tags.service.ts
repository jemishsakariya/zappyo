/**
 * Tags: list and search, create, change, merge and delete (kyp/backend/api-design.md, tags).
 *
 * Rules:
 * - Merging moves the tag to every game of the source; a game that had both keeps the target once. The
 *   source is then deleted and the target's `games_count` recounted.
 * - Deleting a tag takes it off every game. Unlike a category, a game never needs a tag, so no target is
 *   asked for.
 * - Delete is a soft delete, so the slug becomes free again. The old address redirects to the target of a
 *   merge once redirects exist (P4-BE-03).
 * - Every change is audit-logged in its own transaction.
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import { createSlug } from '@zappyo/utilities';
import {
  parseSort,
  publicPaths,
  TAG_SORT_FIELDS,
  type AdminTag,
  type CacheTag,
  type CreateTagBody,
  type ListTagsQuery,
  type UpdateTagBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { publicGameSlugsIn } from '../../common/catalogue/public-game-slugs.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { changePublicPath, recordMovedPath, releasePath } from '../seo/index.js';
import { tagsForTagChange } from './tags.cache-tags.js';
import { auditSnapshot, toAdminTag } from './tags.mapper.js';
import type { Database, TagRow, TagsRepository } from './tags.repository.js';

/**
 * The permissions that may list and search the tags: their own, and `games.edit`, as the game editor's
 * tags field searches them (P2-AD-12).
 */
export const TAG_LIST_PERMISSIONS = ['tags.manage', 'games.edit'] as const;

export interface TagsService {
  /** A page of tags, for an admin with one of `TAG_LIST_PERMISSIONS`. */
  list(actor: AdminSessionContext, query: ListTagsQuery): Promise<Page<AdminTag>>;
  /** One tag, for its edit dialog opened from a link (`/tags?edit={tagId}`, P4-AD-06). */
  get(tagId: string): Promise<AdminTag>;
  create(
    actor: AdminSessionContext,
    body: CreateTagBody,
    context: RequestContext,
  ): Promise<AdminTag>;
  update(
    actor: AdminSessionContext,
    tagId: string,
    body: UpdateTagBody,
    context: RequestContext,
  ): Promise<AdminTag>;
  /** Moves the tag's games to the target, then deletes the tag; returns the target. */
  merge(
    actor: AdminSessionContext,
    tagId: string,
    targetTagId: string,
    context: RequestContext,
  ): Promise<AdminTag>;
  remove(actor: AdminSessionContext, tagId: string, context: RequestContext): Promise<void>;
}

export interface TagsServiceDependencies {
  database: DatabaseClient;
  repository: TagsRepository;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

const NOT_FOUND_MESSAGE = 'This tag does not exist.';
const STALE_MESSAGE = 'Someone else changed this tag. Reload and try again.';

export function createTagsService({
  database,
  repository,
  audit,
  clock,
  cacheInvalidator,
}: TagsServiceDependencies): TagsService {
  /** Call after the commit: the website's tag pages follow at once. */
  async function refresh(tags: CacheTag[], context: RequestContext): Promise<void> {
    await cacheInvalidator.invalidate(tags, context);
  }

  async function loadTag(client: Database, tagId: string): Promise<TagRow> {
    const tag = await repository.findById(client, tagId);
    if (tag === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return tag;
  }

  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', 'Another tag already uses this slug.');
      }
      throw error;
    }
  }

  return {
    async list(actor, query) {
      if (!TAG_LIST_PERMISSIONS.some((permission) => actor.permissions.includes(permission))) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          { q: query.q, sort: parseSort(query.sort, TAG_SORT_FIELDS) },
          window,
        );
        return { items: items.map(toAdminTag), total };
      });
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.name);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The name gives no slug. Type a slug with letters or digits.',
        );
      }
      const created = await runInTransaction(database, async (transaction) => {
        await releasePath(transaction, publicPaths.tag(slug));
        const created = await withSlugCheck(async () =>
          repository.create(transaction, {
            slug,
            name: body.name,
            description: body.description,
            isVisible: body.isVisible,
            isIndexable: body.isIndexable,
          }),
        );
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'tags.created',
            entityType: 'tag',
            entityId: created.id,
            summary: `Created tag ${created.name}`,
            details: { after: auditSnapshot(created) },
            context,
          },
          transaction,
        );
        return created;
      });
      await refresh(tagsForTagChange([created.slug]), context);
      return toAdminTag(created);
    },

    async get(tagId) {
      return toAdminTag(await loadTag(database, tagId));
    },

    async update(actor, tagId, { updatedAt, ...change }, context) {
      const { tags, after } = await runInTransaction(database, async (transaction) => {
        const before = await loadTag(transaction, tagId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const saved = await withSlugCheck(async () =>
          repository.update(transaction, tagId, change, before.updatedAt, clock.now()),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadTag(transaction, tagId);
        // A tag the public could see leaves a 301 from its old address (P4-BE-03).
        await changePublicPath(transaction, {
          oldPath: publicPaths.tag(before.slug),
          newPath: publicPaths.tag(after.slug),
          wasPublic: before.isVisible,
        });
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'tags.updated',
            entityType: 'tag',
            entityId: tagId,
            summary: `Changed tag ${after.name}`,
            details: { before: auditSnapshot(before), after: auditSnapshot(after) },
            context,
          },
          transaction,
        );
        // Game pages show the tag: a new name, slug or visibility changes them.
        const shownOnGamePages =
          before.name !== after.name ||
          before.slug !== after.slug ||
          before.isVisible !== after.isVisible;
        return {
          tags: tagsForTagChange(
            [before.slug, after.slug],
            shownOnGamePages ? await publicGameSlugsIn(transaction, { tagIds: [tagId] }) : [],
            { pathMoved: before.slug !== after.slug },
          ),
          after,
        };
      });
      await refresh(tags, context);
      return toAdminTag(after);
    },

    async merge(actor, tagId, targetTagId, context) {
      const { tags, merged } = await runInTransaction(database, async (transaction) => {
        const source = await loadTag(transaction, tagId);
        if (targetTagId === tagId) {
          throw new ValidationError('VALIDATION_ERROR', 'Choose a different tag to merge into.');
        }
        const target = await repository.findById(transaction, targetTagId);
        if (target === null) {
          throw new ValidationError('VALIDATION_ERROR', 'The target tag does not exist.');
        }
        const gameSlugs = await publicGameSlugsIn(transaction, { tagIds: [source.id] });
        const now = clock.now();
        await repository.moveGames(transaction, source.id, target.id, now);
        await repository.softDelete(transaction, source.id, now);
        await repository.recountGames(transaction, target.id);
        if (source.isVisible) {
          await recordMovedPath(
            transaction,
            publicPaths.tag(source.slug),
            publicPaths.tag(target.slug),
          );
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'tags.merged',
            entityType: 'tag',
            entityId: source.id,
            summary: `Merged tag ${source.name} into ${target.name}`,
            details: {
              before: auditSnapshot(source),
              targetTagId: target.id,
              gamesMoved: source._count.games,
            },
            context,
          },
          transaction,
        );
        return {
          tags: tagsForTagChange([source.slug, target.slug], gameSlugs, {
            pathMoved: source.isVisible,
          }),
          merged: await loadTag(transaction, target.id),
        };
      });
      await refresh(tags, context);
      return toAdminTag(merged);
    },

    async remove(actor, tagId, context) {
      const tags = await runInTransaction(database, async (transaction) => {
        const tag = await loadTag(transaction, tagId);
        const gameSlugs = await publicGameSlugsIn(transaction, { tagIds: [tag.id] });
        const now = clock.now();
        await repository.removeFromGames(transaction, tag.id);
        await repository.softDelete(transaction, tag.id, now);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'tags.deleted',
            entityType: 'tag',
            entityId: tag.id,
            summary: `Deleted tag ${tag.name}`,
            details: { before: auditSnapshot(tag), gamesUntagged: tag._count.games },
            context,
          },
          transaction,
        );
        return tagsForTagChange([tag.slug], gameSlugs);
      });
      await refresh(tags, context);
    },
  };
}
