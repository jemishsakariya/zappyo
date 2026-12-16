/**
 * Navigation menus for admins and the public (kyp/backend/api-design.md, navigation; P4-BE-11).
 *
 * Rules:
 * - A menu's key is unique and, like its location, never changes. A new menu goes after the others of its
 *   location.
 * - The items are saved whole, in order (`PUT …/items`), checked against the `updatedAt` the form loaded.
 *   A category, page or collection item must point at one that exists (not deleted); it may be hidden or
 *   unpublished, and then the public menu leaves it out until it is public.
 * - Every change refreshes `navigation`. The public answer is built from the menus and the public catalogue and
 *   kept in Redis (`CACHED_READS.navigation`, P4-BE-13); categories, pages and collections a menu can link to
 *   carry the `navigation` tag on their changes too, so a renamed or unpublished target shows at once.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  NAVIGATION_LINK_TARGETS_MAX,
  PublicNavigationSchema,
  type AdminNavigationMenu,
  type NavigationLinkTarget,
  type NavigationLinkTargets,
  type NavigationLinkType,
  type CreateNavigationMenuBody,
  type NavigationItemInput,
  type PublicNavigation,
  type ReplaceNavigationItemsBody,
  type UpdateNavigationMenuBody,
} from '@zappyo/validation';

import type { AuditAction, AuditLog, JsonObject } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { tagsForNavigationChange } from './navigation.cache-tags.js';
import type { LinkResolver } from './navigation.links.js';
import {
  itemsAuditSnapshot,
  menuAuditSnapshot,
  toAdminNavigationMenu,
  toPublicNavigation,
} from './navigation.mapper.js';
import type { Database, NavigationMenuRow, NavigationRepository } from './navigation.repository.js';

const NOT_FOUND_MESSAGE = 'This menu does not exist.';
const STALE_MESSAGE = 'Someone else changed this menu. Reload and try again.';

export interface NavigationService {
  list(): Promise<AdminNavigationMenu[]>;
  createMenu(
    actor: AdminSessionContext,
    body: CreateNavigationMenuBody,
    context: RequestContext,
  ): Promise<AdminNavigationMenu>;
  updateMenu(
    actor: AdminSessionContext,
    menuId: string,
    body: UpdateNavigationMenuBody,
    context: RequestContext,
  ): Promise<AdminNavigationMenu>;
  /** Deletes the menu with its items. */
  deleteMenu(actor: AdminSessionContext, menuId: string, context: RequestContext): Promise<void>;
  replaceItems(
    actor: AdminSessionContext,
    menuId: string,
    body: ReplaceNavigationItemsBody,
    context: RequestContext,
  ): Promise<AdminNavigationMenu>;
  /** Every category, page and collection a menu item may point at, by name, with where each leads now. */
  linkTargets(): Promise<NavigationLinkTargets>;
  /** Every visible menu as the website draws it. */
  publicNavigation(): Promise<PublicNavigation>;
}

export interface NavigationServiceDependencies {
  database: DatabaseClient;
  repository: NavigationRepository;
  links: LinkResolver;
  audit: Pick<AuditLog, 'record'>;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  /** The public answer is cached in Redis (`CACHED_READS.navigation`), made stale by `navigation`. */
  cache: Pick<Cache, 'getOrLoad'>;
}

export function createNavigationService({
  database,
  repository,
  links,
  audit,
  clock,
  cacheInvalidator,
  cache,
}: NavigationServiceDependencies): NavigationService {
  async function present(client: Database, row: NavigationMenuRow): Promise<AdminNavigationMenu> {
    return toAdminNavigationMenu(row, await links.load(client, row.items));
  }

  async function loadMenu(client: Database, menuId: string): Promise<NavigationMenuRow> {
    const menu = await repository.findMenu(client, menuId);
    if (menu === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return menu;
  }

  async function record(
    transaction: Transaction,
    actor: AdminSessionContext,
    context: RequestContext,
    entry: { action: AuditAction; entityId: string; summary: string; details: JsonObject },
  ): Promise<void> {
    await audit.record(
      { adminUserId: actor.adminUserId, entityType: 'navigation_menu', ...entry, context },
      transaction,
    );
  }

  /** A category, page or collection item must point at one that exists. */
  async function checkTargets(
    client: Database,
    items: readonly NavigationItemInput[],
  ): Promise<void> {
    const linkOf = await links.load(client, items);
    const missing = items.find(
      (item) =>
        item.linkType !== 'INTERNAL_PATH' &&
        item.linkType !== 'EXTERNAL' &&
        linkOf(item).targetName === null,
    );
    if (missing !== undefined) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        `"${missing.label}" points at something that no longer exists. Choose it again.`,
      );
    }
  }

  /** Runs a change, then refreshes the menus on the website. */
  async function change<Result>(
    context: RequestContext,
    work: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> {
    const result = await runInTransaction(database, work);
    await cacheInvalidator.invalidate(tagsForNavigationChange(), context);
    return result;
  }

  return {
    async list() {
      const rows = await repository.listMenus(database);
      const linkOf = await links.load(
        database,
        rows.flatMap((row) => row.items),
      );
      return rows.map((row) => toAdminNavigationMenu(row, linkOf));
    },

    async createMenu(actor, body, context) {
      return change(context, async (transaction) => {
        if (await repository.keyExists(transaction, body.key)) {
          throw new ConflictError('ALREADY_EXISTS', 'Another menu already has this key.');
        }
        const menuId = await repository.createMenu(transaction, {
          ...body,
          sortOrder: await repository.nextMenuOrder(transaction, body.location),
        });
        const created = await loadMenu(transaction, menuId);
        await record(transaction, actor, context, {
          action: 'navigation.menu_created',
          entityId: menuId,
          summary: `Created menu ${body.title}`,
          details: { after: menuAuditSnapshot(created) },
        });
        return present(transaction, created);
      });
    },

    async updateMenu(actor, menuId, { updatedAt, ...fields }, context) {
      return change(context, async (transaction) => {
        const before = await loadMenu(transaction, menuId);
        const changes = {
          ...(fields.title === undefined ? {} : { title: fields.title }),
          ...(fields.isVisible === undefined ? {} : { isVisible: fields.isVisible }),
          ...(fields.sortOrder === undefined ? {} : { sortOrder: fields.sortOrder }),
        };
        if (!(await repository.updateMenu(transaction, menuId, new Date(updatedAt), changes))) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadMenu(transaction, menuId);
        await record(transaction, actor, context, {
          action: 'navigation.menu_updated',
          entityId: menuId,
          summary: `Changed menu ${after.title}`,
          details: { before: menuAuditSnapshot(before), after: menuAuditSnapshot(after) },
        });
        return present(transaction, after);
      });
    },

    async deleteMenu(actor, menuId, context) {
      await change(context, async (transaction) => {
        const menu = await loadMenu(transaction, menuId);
        await repository.deleteMenu(transaction, menuId);
        await record(transaction, actor, context, {
          action: 'navigation.menu_deleted',
          entityId: menuId,
          summary: `Deleted menu ${menu.title}`,
          details: { before: menuAuditSnapshot(menu), items: itemsAuditSnapshot(menu.items) },
        });
      });
    },

    async replaceItems(actor, menuId, { items, updatedAt }, context) {
      return change(context, async (transaction) => {
        const before = await loadMenu(transaction, menuId);
        if (before.updatedAt.toISOString() !== updatedAt) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await checkTargets(transaction, items);
        await repository.replaceItems(transaction, menuId, items);
        await repository.updateMenu(transaction, menuId, before.updatedAt, {
          updatedAt: clock.now(),
        });
        const after = await loadMenu(transaction, menuId);
        await record(transaction, actor, context, {
          action: 'navigation.items_replaced',
          entityId: menuId,
          summary: `Changed the items of menu ${after.title}`,
          details: {
            before: itemsAuditSnapshot(before.items),
            after: itemsAuditSnapshot(after.items),
          },
        });
        return present(transaction, after);
      });
    },

    async linkTargets() {
      const ids = await repository.listTargets(database, NAVIGATION_LINK_TARGETS_MAX);
      const asItems = (linkType: NavigationLinkType, targets: readonly string[]) =>
        targets.map((target) => ({ linkType, target }));
      const items = [
        ...asItems('CATEGORY', ids.categoryIds),
        ...asItems('PAGE', ids.pageIds),
        ...asItems('COLLECTION', ids.collectionIds),
      ];
      const linkOf = await links.load(database, items);
      const targetsOf = (linkType: NavigationLinkType, targets: readonly string[]) =>
        targets.flatMap((id): NavigationLinkTarget[] => {
          const { href, targetName } = linkOf({ linkType, target: id });
          // Deleted between the two reads: left out.
          return targetName === null ? [] : [{ id, name: targetName, href }];
        });
      return {
        categories: targetsOf('CATEGORY', ids.categoryIds),
        pages: targetsOf('PAGE', ids.pageIds),
        collections: targetsOf('COLLECTION', ids.collectionIds),
      };
    },

    async publicNavigation() {
      const { name, group, ttlSeconds } = CACHED_READS.navigation;
      return cache.getOrLoad(
        name,
        { ttlSeconds, group, schema: PublicNavigationSchema },
        async () => {
          const rows = (await repository.listMenus(database)).filter((row) => row.isVisible);
          const linkOf = await links.load(
            database,
            rows.flatMap((row) => row.items.filter((item) => item.isVisible)),
          );
          return toPublicNavigation(rows, linkOf);
        },
      );
    },
  };
}
