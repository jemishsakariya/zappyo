/**
 * FAQ groups and questions for admins (kyp/backend/api-design.md, faqs; P4-BE-10).
 *
 * Rules:
 * - A global or developer group needs `faqs.manage`. A game group needs `faqs.manage` or `games.edit`, a
 *   category group `faqs.manage` or `categories.manage` (decision 0025 point 3). The routes only ask for a
 *   session; the checks are here.
 * - The list shows every scope to `faqs.manage`; the others see the groups of one game or category they may
 *   edit (the game editor and the category form ask for them that way).
 * - A group's scope and owner never change. A game group needs a game that exists (one in the bin too), a
 *   category group a category that is not deleted.
 * - Answers are sanitised on save; one that is empty afterwards is refused. A group holds at most
 *   `FAQ_GROUP_MAX_QUESTIONS` questions. New groups and questions go last.
 * - Edits check the `updatedAt` the form loaded. A question change marks its group changed too.
 * - The website is refreshed for the group's place only: `faqs` for the site and developer FAQs, the game's
 *   page while the game is public, the category's page while the category is visible.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  FAQ_GROUP_MAX_QUESTIONS,
  type AdminFaqGroup,
  type CacheTag,
  type CreateFaqBody,
  type CreateFaqGroupBody,
  type FaqScope,
  type ListFaqGroupsQuery,
  type PermissionKey,
  type ReorderFaqsBody,
  type UpdateFaqBody,
  type UpdateFaqGroupBody,
} from '@zappyo/validation';

import type { AuditAction, AuditLog, JsonObject } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { loadGameCacheFacts } from '../../common/catalogue/game-cache-tags.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { tagsForFaqChange, type FaqPlaceFacts } from './faqs.cache-tags.js';
import { faqAuditSnapshot, groupAuditSnapshot, toAdminFaqGroup } from './faqs.mapper.js';
import type {
  Database,
  FaqGroupPlace,
  FaqGroupRow,
  FaqRow,
  FaqsRepository,
} from './faqs.repository.js';

const GROUP_NOT_FOUND = 'This FAQ group does not exist.';
const FAQ_NOT_FOUND = 'This question does not exist.';
const STALE_MESSAGE = 'Someone else changed this. Reload and try again.';
const FORBIDDEN_MESSAGE = 'You do not have permission to do this.';

/** Besides `faqs.manage`, who may edit the groups of each scope. */
const OWNER_EDIT_PERMISSION: Record<FaqScope, PermissionKey | null> = {
  GLOBAL: null,
  DEVELOPER: null,
  GAME: 'games.edit',
  CATEGORY: 'categories.manage',
};

export interface FaqsService {
  list(actor: AdminSessionContext, query: ListFaqGroupsQuery): Promise<Page<AdminFaqGroup>>;
  createGroup(
    actor: AdminSessionContext,
    body: CreateFaqGroupBody,
    context: RequestContext,
  ): Promise<AdminFaqGroup>;
  updateGroup(
    actor: AdminSessionContext,
    groupId: string,
    body: UpdateFaqGroupBody,
    context: RequestContext,
  ): Promise<AdminFaqGroup>;
  /** Deletes the group with its questions. */
  deleteGroup(actor: AdminSessionContext, groupId: string, context: RequestContext): Promise<void>;
  /** Adds a question at the end; answers with the whole group. */
  createFaq(
    actor: AdminSessionContext,
    groupId: string,
    body: CreateFaqBody,
    context: RequestContext,
  ): Promise<AdminFaqGroup>;
  updateFaq(
    actor: AdminSessionContext,
    faqId: string,
    body: UpdateFaqBody,
    context: RequestContext,
  ): Promise<AdminFaqGroup>;
  deleteFaq(actor: AdminSessionContext, faqId: string, context: RequestContext): Promise<void>;
  /** Saves the order of every question of the group. */
  reorderFaqs(
    actor: AdminSessionContext,
    groupId: string,
    body: ReorderFaqsBody,
    context: RequestContext,
  ): Promise<AdminFaqGroup>;
}

export interface FaqsServiceDependencies {
  database: DatabaseClient;
  repository: FaqsRepository;
  audit: Pick<AuditLog, 'record'>;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

function mayEdit(actor: AdminSessionContext, scope: FaqScope): boolean {
  const ownerPermission = OWNER_EDIT_PERMISSION[scope];
  return (
    actor.permissions.includes('faqs.manage') ||
    (ownerPermission !== null && actor.permissions.includes(ownerPermission))
  );
}

function requireEdit(actor: AdminSessionContext, scope: FaqScope): void {
  if (!mayEdit(actor, scope)) {
    throw new ForbiddenError('FORBIDDEN', FORBIDDEN_MESSAGE);
  }
}

/**
 * The list filter an admin may use: everything with `faqs.manage`, otherwise the groups of one game or
 * category they may edit.
 */
function allowedFilter(
  actor: AdminSessionContext,
  { scope, gameId, categoryId }: ListFaqGroupsQuery,
): { scope?: FaqScope; gameId?: string; categoryId?: string } {
  const filter = {
    ...(scope === undefined ? {} : { scope }),
    ...(gameId === undefined ? {} : { gameId }),
    ...(categoryId === undefined ? {} : { categoryId }),
  };
  if (actor.permissions.includes('faqs.manage')) {
    return filter;
  }
  const ownerScope = gameId === undefined ? null : 'GAME';
  const scopeOfOwner = categoryId === undefined ? ownerScope : 'CATEGORY';
  const onlyOneOwner = gameId === undefined || categoryId === undefined;
  if (
    scopeOfOwner === null ||
    !onlyOneOwner ||
    (scope !== undefined && scope !== scopeOfOwner) ||
    !mayEdit(actor, scopeOfOwner)
  ) {
    throw new ForbiddenError('FORBIDDEN', FORBIDDEN_MESSAGE);
  }
  return { ...filter, scope: scopeOfOwner };
}

function placeOf(row: Pick<FaqGroupRow, 'scope' | 'gameId' | 'categoryId'>): FaqGroupPlace {
  return { scope: row.scope, gameId: row.gameId, categoryId: row.categoryId };
}

export function createFaqsService({
  database,
  repository,
  audit,
  clock,
  sanitizeHtml,
  cacheInvalidator,
}: FaqsServiceDependencies): FaqsService {
  /** The website pages that show the groups of this place. */
  async function tagsForPlace(client: Database, place: FaqGroupPlace): Promise<CacheTag[]> {
    return tagsForFaqChange(await placeFactsOf(client, place));
  }

  async function placeFactsOf(client: Database, place: FaqGroupPlace): Promise<FaqPlaceFacts> {
    if (place.gameId !== null) {
      const facts = (await loadGameCacheFacts(client, [place.gameId])).get(place.gameId);
      return facts === undefined
        ? { kind: 'gone' }
        : { kind: 'game', slug: facts.slug, isPublic: facts.isPublic };
    }
    if (place.categoryId !== null) {
      const category = await client.category.findFirst({
        where: { id: place.categoryId, deletedAt: null },
        select: { slug: true, isVisible: true },
      });
      return category === null
        ? { kind: 'gone' }
        : { kind: 'category', slug: category.slug, isVisible: category.isVisible };
    }
    return { kind: 'site' };
  }

  async function loadGroup(client: Database, groupId: string): Promise<FaqGroupRow> {
    const group = await repository.findGroup(client, groupId);
    if (group === null) {
      throw new NotFoundError('NOT_FOUND', GROUP_NOT_FOUND);
    }
    return group;
  }

  async function loadFaq(client: Database, faqId: string): Promise<FaqRow> {
    const faq = await repository.findFaq(client, faqId);
    if (faq === null) {
      throw new NotFoundError('NOT_FOUND', FAQ_NOT_FOUND);
    }
    return faq;
  }

  function cleanAnswer(answerHtml: string): string {
    const clean = sanitizeHtml(answerHtml).trim();
    if (clean === '') {
      throw new ValidationError('VALIDATION_ERROR', 'Write an answer.');
    }
    return clean;
  }

  async function checkOwnerExists(client: Database, place: FaqGroupPlace): Promise<void> {
    if (place.gameId !== null && !(await repository.gameExists(client, place.gameId))) {
      throw new ValidationError('VALIDATION_ERROR', 'The chosen game does not exist.');
    }
    if (place.categoryId !== null && !(await repository.categoryExists(client, place.categoryId))) {
      throw new ValidationError('VALIDATION_ERROR', 'The chosen category does not exist.');
    }
  }

  async function record(
    transaction: Transaction,
    actor: AdminSessionContext,
    context: RequestContext,
    entry: {
      action: AuditAction;
      entityType: 'faq_group' | 'faq';
      entityId: string;
      summary: string;
      details: JsonObject;
    },
  ): Promise<void> {
    await audit.record({ adminUserId: actor.adminUserId, ...entry, context }, transaction);
  }

  /**
   * Runs a change to one group's place in a transaction, then refreshes the pages that show that place.
   * `work` answers with the group's id, or `null` when the group is gone.
   */
  async function change(
    place: FaqGroupPlace,
    context: RequestContext,
    work: (transaction: Transaction) => Promise<string | null>,
  ): Promise<AdminFaqGroup | null> {
    const { group, tags } = await runInTransaction(database, async (transaction) => {
      const groupId = await work(transaction);
      return {
        group: groupId === null ? null : toAdminFaqGroup(await loadGroup(transaction, groupId)),
        tags: await tagsForPlace(transaction, place),
      };
    });
    await cacheInvalidator.invalidate(tags, context);
    return group;
  }

  /** As `change`, for work that keeps the group. */
  async function changeGroup(
    place: FaqGroupPlace,
    context: RequestContext,
    work: (transaction: Transaction) => Promise<string>,
  ): Promise<AdminFaqGroup> {
    const group = await change(place, context, work);
    if (group === null) {
      throw new NotFoundError('NOT_FOUND', GROUP_NOT_FOUND);
    }
    return group;
  }

  return {
    async list(actor, query) {
      const filter = allowedFilter(actor, query);
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(database, filter, window);
        return { items: items.map(toAdminFaqGroup), total };
      });
    },

    async createGroup(actor, body, context) {
      requireEdit(actor, body.scope);
      const place: FaqGroupPlace = {
        scope: body.scope,
        gameId: body.gameId ?? null,
        categoryId: body.categoryId ?? null,
      };
      return changeGroup(place, context, async (transaction) => {
        await checkOwnerExists(transaction, place);
        const groupId = await repository.createGroup(transaction, {
          ...place,
          title: body.title,
          isVisible: body.isVisible,
          sortOrder: await repository.nextGroupOrder(transaction, place),
        });
        const created = await loadGroup(transaction, groupId);
        await record(transaction, actor, context, {
          action: 'faq_groups.created',
          entityType: 'faq_group',
          entityId: groupId,
          summary: `Created FAQ group ${body.title}`,
          details: { after: groupAuditSnapshot(created) },
        });
        return groupId;
      });
    },

    async updateGroup(actor, groupId, { updatedAt, ...fields }, context) {
      const before = await loadGroup(database, groupId);
      requireEdit(actor, before.scope);
      return changeGroup(placeOf(before), context, async (transaction) => {
        const current = await loadGroup(transaction, groupId);
        const changes = {
          ...(fields.title === undefined ? {} : { title: fields.title }),
          ...(fields.isVisible === undefined ? {} : { isVisible: fields.isVisible }),
          ...(fields.sortOrder === undefined ? {} : { sortOrder: fields.sortOrder }),
        };
        if (!(await repository.updateGroup(transaction, groupId, new Date(updatedAt), changes))) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadGroup(transaction, groupId);
        await record(transaction, actor, context, {
          action: 'faq_groups.updated',
          entityType: 'faq_group',
          entityId: groupId,
          summary: `Changed FAQ group ${after.title}`,
          details: { before: groupAuditSnapshot(current), after: groupAuditSnapshot(after) },
        });
        return groupId;
      });
    },

    async deleteGroup(actor, groupId, context) {
      const group = await loadGroup(database, groupId);
      requireEdit(actor, group.scope);
      await change(placeOf(group), context, async (transaction) => {
        const current = await loadGroup(transaction, groupId);
        await repository.deleteGroup(transaction, groupId);
        await record(transaction, actor, context, {
          action: 'faq_groups.deleted',
          entityType: 'faq_group',
          entityId: groupId,
          summary: `Deleted FAQ group ${current.title}`,
          details: {
            before: groupAuditSnapshot(current),
            questionsDeleted: current.faqs.length,
          },
        });
        return null;
      });
    },

    async createFaq(actor, groupId, body, context) {
      const group = await loadGroup(database, groupId);
      requireEdit(actor, group.scope);
      const answerHtml = cleanAnswer(body.answerHtml);
      return changeGroup(placeOf(group), context, async (transaction) => {
        const current = await loadGroup(transaction, groupId);
        if (current.faqs.length >= FAQ_GROUP_MAX_QUESTIONS) {
          throw new BusinessRuleError(
            'FAQ_GROUP_FULL',
            `A group holds at most ${FAQ_GROUP_MAX_QUESTIONS} questions.`,
          );
        }
        const sortOrder = current.faqs.reduce((last, faq) => Math.max(last, faq.sortOrder + 1), 0);
        const faqId = await repository.createFaq(transaction, {
          groupId,
          question: body.question,
          answerHtml,
          isVisible: body.isVisible,
          sortOrder,
        });
        await repository.touchGroup(transaction, groupId, clock.now());
        await record(transaction, actor, context, {
          action: 'faqs.created',
          entityType: 'faq',
          entityId: faqId,
          summary: `Added a question to FAQ group ${current.title}`,
          details: {
            after: { groupId, question: body.question, answerHtml, isVisible: body.isVisible },
          },
        });
        return groupId;
      });
    },

    async updateFaq(actor, faqId, { updatedAt, ...fields }, context) {
      const faq = await loadFaq(database, faqId);
      const group = await loadGroup(database, faq.groupId);
      requireEdit(actor, group.scope);
      const changes = {
        ...(fields.question === undefined ? {} : { question: fields.question }),
        ...(fields.answerHtml === undefined ? {} : { answerHtml: cleanAnswer(fields.answerHtml) }),
        ...(fields.isVisible === undefined ? {} : { isVisible: fields.isVisible }),
      };
      return changeGroup(placeOf(group), context, async (transaction) => {
        const before = await loadFaq(transaction, faqId);
        if (!(await repository.updateFaq(transaction, faqId, new Date(updatedAt), changes))) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await repository.touchGroup(transaction, before.groupId, clock.now());
        const after = await loadFaq(transaction, faqId);
        await record(transaction, actor, context, {
          action: 'faqs.updated',
          entityType: 'faq',
          entityId: faqId,
          summary: `Changed the question ${after.question}`,
          details: { before: faqAuditSnapshot(before), after: faqAuditSnapshot(after) },
        });
        return before.groupId;
      });
    },

    async deleteFaq(actor, faqId, context) {
      const faq = await loadFaq(database, faqId);
      const group = await loadGroup(database, faq.groupId);
      requireEdit(actor, group.scope);
      await changeGroup(placeOf(group), context, async (transaction) => {
        const before = await loadFaq(transaction, faqId);
        await repository.deleteFaq(transaction, faqId);
        await repository.touchGroup(transaction, before.groupId, clock.now());
        await record(transaction, actor, context, {
          action: 'faqs.deleted',
          entityType: 'faq',
          entityId: faqId,
          summary: `Deleted the question ${before.question}`,
          details: { before: faqAuditSnapshot(before) },
        });
        return before.groupId;
      });
    },

    async reorderFaqs(actor, groupId, { faqIds }, context) {
      const group = await loadGroup(database, groupId);
      requireEdit(actor, group.scope);
      return changeGroup(placeOf(group), context, async (transaction) => {
        const current = await loadGroup(transaction, groupId);
        const known = new Set(current.faqs.map((faq) => faq.id));
        if (faqIds.length !== known.size || faqIds.some((id) => !known.has(id))) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'List every question of the group once. Reload and try again.',
          );
        }
        await repository.setFaqOrder(transaction, faqIds);
        await repository.touchGroup(transaction, groupId, clock.now());
        await record(transaction, actor, context, {
          action: 'faqs.reordered',
          entityType: 'faq_group',
          entityId: groupId,
          summary: `Changed the order of the questions in FAQ group ${current.title}`,
          details: { before: current.faqs.map((faq) => faq.id), after: [...faqIds] },
        });
        return groupId;
      });
    },
  };
}
