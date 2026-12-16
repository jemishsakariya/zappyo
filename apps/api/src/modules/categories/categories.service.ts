/**
 * Categories: the tree, create, change, move, reorder, merge and delete (kyp/backend/api-design.md,
 * categories; database-design.md section 5).
 *
 * Rules:
 * - At most `CATEGORY_MAX_DEPTH` levels and no cycles (`categories.rules.ts`). Every change to the tree
 *   takes one lock first, so two moves at the same time cannot build a loop between them.
 * - At most `CATEGORY_MAX_COUNT` categories, because the admin list returns them all at once.
 * - A category with children cannot be merged or deleted: move or delete the children first.
 * - A category with games is deleted only with a target category that takes its games
 *   (`CATEGORY_HAS_GAMES` otherwise). Merging always moves the games to the target. Games whose primary
 *   category was the source get the target as primary category.
 * - Delete is a soft delete, so the slug becomes free again. The old address redirects to the target once
 *   redirects exist (P4-BE, url_redirects).
 * - The description is HTML: it passes through the rich-text sanitiser before it is saved.
 * - Every change is audit-logged in its own transaction.
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import { createSlug } from '@zappyo/utilities';
import {
  CATEGORY_MAX_COUNT,
  publicPaths,
  type AdminCategory,
  type CacheTag,
  type CreateCategoryBody,
  type ReorderCategoriesBody,
  type UpdateCategoryBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { publicGameSlugsIn } from '../../common/catalogue/public-game-slugs.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { deleteCategoryFaqGroups, moveCategoryFaqGroups } from '../faqs/index.js';
import { changePublicPath, recordMovedPath, releasePath } from '../seo/index.js';
import { tagsForCategoryChange } from './categories.cache-tags.js';
import { auditSnapshot, toAdminCategory } from './categories.mapper.js';
import type {
  CategoriesRepository,
  CategoryFields,
  CategoryRow,
  Database,
} from './categories.repository.js';
import {
  checkMove,
  checkNewCategory,
  descendantsOf,
  inTreeOrder,
  isCompleteSiblingList,
  type TreeProblem,
} from './categories.rules.js';

/**
 * The permissions that may read the tree: its own, and `games.view`, as the games list filters by category
 * and the game editor chooses them (P2-AD-09).
 */
export const CATEGORY_TREE_PERMISSIONS = ['categories.manage', 'games.view'] as const;

export interface CategoriesService {
  /** Every category in tree order, for an admin with one of `CATEGORY_TREE_PERMISSIONS`. */
  tree(actor: AdminSessionContext): Promise<AdminCategory[]>;
  get(categoryId: string): Promise<AdminCategory>;
  create(
    actor: AdminSessionContext,
    body: CreateCategoryBody,
    context: RequestContext,
  ): Promise<AdminCategory>;
  update(
    actor: AdminSessionContext,
    categoryId: string,
    body: UpdateCategoryBody,
    context: RequestContext,
  ): Promise<AdminCategory>;
  /** Puts the children of one parent in the given order; returns the whole tree. */
  reorder(
    actor: AdminSessionContext,
    body: ReorderCategoriesBody,
    context: RequestContext,
  ): Promise<AdminCategory[]>;
  /** Moves every game of the category to the target, then deletes the category; returns the target. */
  merge(
    actor: AdminSessionContext,
    categoryId: string,
    targetCategoryId: string,
    context: RequestContext,
  ): Promise<AdminCategory>;
  remove(
    actor: AdminSessionContext,
    categoryId: string,
    targetCategoryId: string | undefined,
    context: RequestContext,
  ): Promise<void>;
}

export interface CategoriesServiceDependencies {
  database: DatabaseClient;
  repository: CategoriesRepository;
  audit: AuditLog;
  clock: Clock;
  /** The rich-text sanitiser (`common/html/sanitize.ts`). */
  sanitizeHtml: SanitizeHtml;
  /** Turns the icon and banner keys into URLs on the assets host. */
  publicUrls: Pick<PublicUrls, 'media'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

const NOT_FOUND_MESSAGE = 'This category does not exist.';
const STALE_MESSAGE = 'Someone else changed this category. Reload and try again.';
const SLUG_TAKEN_MESSAGE = 'Another category already uses this slug.';

function treeProblemError(problem: TreeProblem): Error {
  switch (problem) {
    case 'CYCLE':
      return new BusinessRuleError(
        'CATEGORY_CYCLE',
        'A category cannot move under itself or under one of its own subcategories.',
      );
    case 'TOO_DEEP':
      return new BusinessRuleError(
        'CATEGORY_TOO_DEEP',
        'Categories nest at most three levels deep.',
      );
    case 'PARENT_NOT_FOUND':
      return new ValidationError('VALIDATION_ERROR', 'The chosen parent category does not exist.');
  }
}

export function createCategoriesService({
  database,
  repository,
  audit,
  clock,
  sanitizeHtml,
  publicUrls,
  cacheInvalidator,
}: CategoriesServiceDependencies): CategoriesService {
  /** Call after the commit: the website's category pages and menus follow at once. */
  async function refresh(tags: CacheTag[], context: RequestContext): Promise<void> {
    await cacheInvalidator.invalidate(tags, context);
  }

  async function loadCategory(client: Database, categoryId: string): Promise<CategoryRow> {
    const category = await repository.findById(client, categoryId);
    if (category === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return category;
  }

  /** The category in the contract, with its depth worked out from the whole tree. */
  async function present(client: Database, category: CategoryRow): Promise<AdminCategory> {
    const all = await repository.listAll(client);
    const entry = inTreeOrder(all).find(({ node }) => node.id === category.id);
    return toAdminCategory(category, entry?.depth ?? 1, publicUrls);
  }

  async function presentTree(client: Database): Promise<AdminCategory[]> {
    return inTreeOrder(await repository.listAll(client)).map(({ node, depth }) =>
      toAdminCategory(node, depth, publicUrls),
    );
  }

  /** The icon and banner must be images in the media library. */
  async function requireImages(
    client: Database,
    mediaIds: ReadonlyArray<string | null | undefined>,
  ): Promise<void> {
    const wanted = [...new Set(mediaIds.filter((id): id is string => typeof id === 'string'))];
    const found = await repository.existingImageIds(client, wanted);
    if (found.length !== wanted.length) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        'The chosen icon or banner is not an image in the media library.',
      );
    }
  }

  /**
   * A merge, or a delete into another category: the source's address leads to the target with a 301 when
   * the public could see the source (P4-BE-03).
   */
  async function moveAddress(
    transaction: Transaction,
    source: Pick<CategoryRow, 'slug' | 'isVisible'>,
    target: Pick<CategoryRow, 'slug'>,
  ): Promise<void> {
    if (source.isVisible) {
      await recordMovedPath(
        transaction,
        publicPaths.category(source.slug),
        publicPaths.category(target.slug),
      );
    }
  }

  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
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

  /** The target of a merge or delete: another category that exists. */
  async function loadTarget(
    transaction: Transaction,
    sourceId: string,
    targetId: string,
  ): Promise<CategoryRow> {
    if (targetId === sourceId) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        'Choose a different category to receive the games.',
      );
    }
    const target = await repository.findById(transaction, targetId);
    if (target === null) {
      throw new ValidationError('VALIDATION_ERROR', 'The target category does not exist.');
    }
    return target;
  }

  function refuseIfHasChildren(source: CategoryRow, all: readonly CategoryRow[]): void {
    if (all.some((category) => category.parentId === source.id)) {
      throw new BusinessRuleError(
        'CATEGORY_HAS_CHILDREN',
        'This category has subcategories. Move or delete them first.',
      );
    }
  }

  return {
    async tree(actor) {
      if (!CATEGORY_TREE_PERMISSIONS.some((permission) => actor.permissions.includes(permission))) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      return presentTree(database);
    },

    async get(categoryId) {
      return present(database, await loadCategory(database, categoryId));
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.name);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The name gives no slug. Type a slug with letters or digits.',
        );
      }
      const { created, result } = await runInTransaction(database, async (transaction) => {
        await repository.lockTree(transaction);
        const all = await repository.listAll(transaction);
        if (all.length >= CATEGORY_MAX_COUNT) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            `There can be at most ${CATEGORY_MAX_COUNT} categories.`,
          );
        }
        const problem = checkNewCategory(body.parentId, all);
        if (problem !== null) {
          throw treeProblemError(problem);
        }
        await releasePath(transaction, publicPaths.category(slug));
        await requireImages(transaction, [body.iconMediaId, body.bannerMediaId]);
        const siblingOrders = all
          .filter((category) => category.parentId === body.parentId)
          .map((category) => category.sortOrder);
        const fields: CategoryFields = {
          slug,
          name: body.name,
          parentId: body.parentId,
          descriptionHtml: sanitizeHtml(body.descriptionHtml),
          iconMediaId: body.iconMediaId,
          bannerMediaId: body.bannerMediaId,
          colorHue: body.colorHue,
          isVisible: body.isVisible,
          isFeatured: body.isFeatured,
          isIndexable: body.isIndexable,
        };
        const created = await withSlugCheck(async () =>
          repository.create(transaction, {
            ...fields,
            sortOrder: Math.max(-1, ...siblingOrders) + 1,
          }),
        );
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'categories.created',
            entityType: 'category',
            entityId: created.id,
            summary: `Created category ${created.name}`,
            details: { after: auditSnapshot(created) },
            context,
          },
          transaction,
        );
        return { created, result: await present(transaction, created) };
      });
      await refresh(tagsForCategoryChange([created.slug]), context);
      return result;
    },

    async update(actor, categoryId, { updatedAt, ...change }, context) {
      const { tags, result } = await runInTransaction(database, async (transaction) => {
        await repository.lockTree(transaction);
        const before = await loadCategory(transaction, categoryId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        if (change.parentId !== undefined && change.parentId !== before.parentId) {
          const problem = checkMove(
            categoryId,
            change.parentId,
            await repository.listAll(transaction),
          );
          if (problem !== null) {
            throw treeProblemError(problem);
          }
        }
        await requireImages(transaction, [change.iconMediaId, change.bannerMediaId]);
        const saved = await withSlugCheck(async () =>
          repository.update(
            transaction,
            categoryId,
            {
              ...change,
              ...(change.descriptionHtml === undefined
                ? {}
                : { descriptionHtml: sanitizeHtml(change.descriptionHtml) }),
            },
            before.updatedAt,
            clock.now(),
          ),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadCategory(transaction, categoryId);
        // A category the public could see leaves a 301 from its old address (P4-BE-03).
        await changePublicPath(transaction, {
          oldPath: publicPaths.category(before.slug),
          newPath: publicPaths.category(after.slug),
          wasPublic: before.isVisible,
        });
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'categories.updated',
            entityType: 'category',
            entityId: categoryId,
            summary: `Changed category ${after.name}`,
            details: { before: auditSnapshot(before), after: auditSnapshot(after) },
            context,
          },
          transaction,
        );
        // Game pages name the category, and the pages of the categories under it show it in their
        // breadcrumb and are public only while it is visible: a new name, slug, visibility or place
        // changes them.
        const shownOnOtherPages =
          before.name !== after.name ||
          before.slug !== after.slug ||
          before.isVisible !== after.isVisible ||
          before.parentId !== after.parentId;
        const descendantSlugs = shownOnOtherPages
          ? descendantsOf(categoryId, await repository.listAll(transaction)).map(
              (descendant) => descendant.slug,
            )
          : [];
        return {
          tags: tagsForCategoryChange(
            [before.slug, after.slug, ...descendantSlugs],
            shownOnOtherPages
              ? await publicGameSlugsIn(transaction, { categoryIds: [categoryId] })
              : [],
            { pathMoved: before.slug !== after.slug },
          ),
          result: await present(transaction, after),
        };
      });
      await refresh(tags, context);
      return result;
    },

    async reorder(actor, { parentId, orderedIds }, context) {
      const result = await runInTransaction(database, async (transaction) => {
        await repository.lockTree(transaction);
        const all = await repository.listAll(transaction);
        if (!isCompleteSiblingList(parentId, orderedIds, all)) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'List every subcategory of this parent exactly once. Reload and try again.',
          );
        }
        await repository.setSortOrders(transaction, orderedIds, clock.now());
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'categories.reordered',
            entityType: 'category',
            entityId: parentId,
            summary:
              parentId === null ? 'Reordered top-level categories' : 'Reordered subcategories',
            details: { parentId, orderedIds },
            context,
          },
          transaction,
        );
        return presentTree(transaction);
      });
      await refresh(tagsForCategoryChange([]), context);
      return result;
    },

    async merge(actor, categoryId, targetCategoryId, context) {
      const { tags, result } = await runInTransaction(database, async (transaction) => {
        await repository.lockTree(transaction);
        const source = await loadCategory(transaction, categoryId);
        const target = await loadTarget(transaction, categoryId, targetCategoryId);
        refuseIfHasChildren(source, await repository.listAll(transaction));
        const gameSlugs = await publicGameSlugsIn(transaction, { categoryIds: [source.id] });
        const now = clock.now();
        await repository.moveGames(transaction, source.id, target.id, now);
        await moveCategoryFaqGroups(transaction, source.id, target.id);
        await repository.softDelete(transaction, source.id, now);
        await repository.recountGames(transaction, [target.id]);
        await moveAddress(transaction, source, target);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'categories.merged',
            entityType: 'category',
            entityId: source.id,
            summary: `Merged category ${source.name} into ${target.name}`,
            details: {
              before: auditSnapshot(source),
              targetCategoryId: target.id,
              gamesMoved: source._count.games,
            },
            context,
          },
          transaction,
        );
        return {
          tags: tagsForCategoryChange([source.slug, target.slug], gameSlugs, {
            pathMoved: source.isVisible,
          }),
          result: await present(transaction, await loadCategory(transaction, target.id)),
        };
      });
      await refresh(tags, context);
      return result;
    },

    async remove(actor, categoryId, targetCategoryId, context) {
      const tags = await runInTransaction(database, async (transaction) => {
        await repository.lockTree(transaction);
        const source = await loadCategory(transaction, categoryId);
        refuseIfHasChildren(source, await repository.listAll(transaction));
        const now = clock.now();
        let target: CategoryRow | null = null;
        if (targetCategoryId !== undefined) {
          target = await loadTarget(transaction, categoryId, targetCategoryId);
        } else if (source._count.games > 0) {
          throw new BusinessRuleError(
            'CATEGORY_HAS_GAMES',
            'This category has games. Choose a category to move them to.',
            { gamesCount: source._count.games },
          );
        }
        const gameSlugs = await publicGameSlugsIn(transaction, { categoryIds: [source.id] });
        if (target !== null) {
          await repository.moveGames(transaction, source.id, target.id, now);
          await repository.recountGames(transaction, [target.id]);
          await moveAddress(transaction, source, target);
        }
        await deleteCategoryFaqGroups(transaction, source.id);
        await repository.softDelete(transaction, source.id, now);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'categories.deleted',
            entityType: 'category',
            entityId: source.id,
            summary: `Deleted category ${source.name}`,
            details: {
              before: auditSnapshot(source),
              targetCategoryId: target?.id ?? null,
              gamesMoved: target === null ? 0 : source._count.games,
            },
            context,
          },
          transaction,
        );
        return tagsForCategoryChange(
          target === null ? [source.slug] : [source.slug, target.slug],
          gameSlugs,
          { pathMoved: target !== null && source.isVisible },
        );
      });
      await refresh(tags, context);
    },
  };
}
