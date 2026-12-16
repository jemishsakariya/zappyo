/**
 * Database queries for FAQ groups and their questions (kyp/backend/database-design.md, `faq_groups` and
 * `faqs`). Methods that change data take the caller's transaction. A group's questions are always read in
 * their order; hidden ones are left out only by the public reads.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { FaqScope } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

const FAQ_SELECT = {
  id: true,
  groupId: true,
  question: true,
  answerHtml: true,
  isVisible: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const GROUP_SELECT = {
  id: true,
  scope: true,
  gameId: true,
  categoryId: true,
  title: true,
  isVisible: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  game: { select: { title: true } },
  category: { select: { name: true } },
  faqs: {
    select: FAQ_SELECT,
    orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
  },
};

/** Groups and questions in their order; the oldest first among equals. */
const IN_ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

export interface FaqRow {
  id: string;
  groupId: string;
  question: string;
  answerHtml: string;
  isVisible: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface FaqGroupRow {
  id: string;
  scope: FaqScope;
  gameId: string | null;
  categoryId: string | null;
  title: string;
  isVisible: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  game: { title: string } | null;
  category: { name: string } | null;
  faqs: FaqRow[];
}

/** Where a group shows: its scope and, for a game or category group, its owner. */
export interface FaqGroupPlace {
  scope: FaqScope;
  gameId: string | null;
  categoryId: string | null;
}

export interface FaqGroupFilter {
  scope?: FaqScope | undefined;
  gameId?: string | undefined;
  categoryId?: string | undefined;
}

/** A group as the website shows it: visible questions only. */
export interface PublicFaqGroupRow {
  title: string;
  faqs: Array<{ question: string; answerHtml: string }>;
}

export interface FaqsRepository {
  list(
    client: Database,
    filter: FaqGroupFilter,
    window: PageWindow,
  ): Promise<{ items: FaqGroupRow[]; total: number }>;
  findGroup(client: Database, groupId: string): Promise<FaqGroupRow | null>;
  findFaq(client: Database, faqId: string): Promise<FaqRow | null>;
  /** The next free place after the groups of the same scope and owner. */
  nextGroupOrder(client: Database, place: FaqGroupPlace): Promise<number>;
  createGroup(
    transaction: Transaction,
    fields: FaqGroupPlace & { title: string; isVisible: boolean; sortOrder: number },
  ): Promise<string>;
  /** Changes the group when it still has `updatedAt`; `false` when someone changed it since. */
  updateGroup(
    transaction: Transaction,
    groupId: string,
    updatedAt: Date,
    fields: { title?: string; isVisible?: boolean; sortOrder?: number },
  ): Promise<boolean>;
  /** Marks the group changed (a question was added, edited, moved or removed). */
  touchGroup(transaction: Transaction, groupId: string, now: Date): Promise<void>;
  deleteGroup(transaction: Transaction, groupId: string): Promise<void>;
  createFaq(
    transaction: Transaction,
    fields: {
      groupId: string;
      question: string;
      answerHtml: string;
      isVisible: boolean;
      sortOrder: number;
    },
  ): Promise<string>;
  updateFaq(
    transaction: Transaction,
    faqId: string,
    updatedAt: Date,
    fields: { question?: string; answerHtml?: string; isVisible?: boolean },
  ): Promise<boolean>;
  deleteFaq(transaction: Transaction, faqId: string): Promise<void>;
  /** Gives each question its place in the list, from 0. */
  setFaqOrder(transaction: Transaction, faqIds: readonly string[]): Promise<void>;
  /** The game exists (a game in the bin too). */
  gameExists(client: Database, gameId: string): Promise<boolean>;
  /** The category exists and is not deleted. */
  categoryExists(client: Database, categoryId: string): Promise<boolean>;
  /** Visible groups of one place, with their visible questions; groups with none are left out. */
  findPublic(client: Database, place: FaqGroupPlace): Promise<PublicFaqGroupRow[]>;
}

function whereOf(filter: FaqGroupFilter): {
  scope?: FaqScope;
  gameId?: string;
  categoryId?: string;
} {
  return {
    ...(filter.scope === undefined ? {} : { scope: filter.scope }),
    ...(filter.gameId === undefined ? {} : { gameId: filter.gameId }),
    ...(filter.categoryId === undefined ? {} : { categoryId: filter.categoryId }),
  };
}

export function createFaqsRepository(): FaqsRepository {
  return {
    async list(client, filter, { skip, take }) {
      const where = whereOf(filter);
      const [items, total] = await Promise.all([
        client.faqGroup.findMany({
          where,
          select: GROUP_SELECT,
          orderBy: [{ scope: 'asc' }, ...IN_ORDER],
          skip,
          take,
        }),
        client.faqGroup.count({ where }),
      ]);
      return { items, total };
    },

    findGroup(client, groupId) {
      return client.faqGroup.findUnique({ where: { id: groupId }, select: GROUP_SELECT });
    },

    findFaq(client, faqId) {
      return client.faq.findUnique({ where: { id: faqId }, select: FAQ_SELECT });
    },

    async nextGroupOrder(client, place) {
      const { _max } = await client.faqGroup.aggregate({ where: place, _max: { sortOrder: true } });
      return _max.sortOrder === null ? 0 : _max.sortOrder + 1;
    },

    async createGroup(transaction, fields) {
      const { id } = await transaction.faqGroup.create({ data: fields, select: { id: true } });
      return id;
    },

    async updateGroup(transaction, groupId, updatedAt, fields) {
      const { count } = await transaction.faqGroup.updateMany({
        where: { id: groupId, updatedAt },
        data: fields,
      });
      return count === 1;
    },

    async touchGroup(transaction, groupId, now) {
      await transaction.faqGroup.update({ where: { id: groupId }, data: { updatedAt: now } });
    },

    async deleteGroup(transaction, groupId) {
      await transaction.faqGroup.delete({ where: { id: groupId } });
    },

    async createFaq(transaction, fields) {
      const { id } = await transaction.faq.create({ data: fields, select: { id: true } });
      return id;
    },

    async updateFaq(transaction, faqId, updatedAt, fields) {
      const { count } = await transaction.faq.updateMany({
        where: { id: faqId, updatedAt },
        data: fields,
      });
      return count === 1;
    },

    async deleteFaq(transaction, faqId) {
      await transaction.faq.delete({ where: { id: faqId } });
    },

    async setFaqOrder(transaction, faqIds) {
      for (const [sortOrder, id] of faqIds.entries()) {
        await transaction.faq.update({ where: { id }, data: { sortOrder } });
      }
    },

    async gameExists(client, gameId) {
      return (await client.game.count({ where: { id: gameId } })) === 1;
    },

    async categoryExists(client, categoryId) {
      return (await client.category.count({ where: { id: categoryId, deletedAt: null } })) === 1;
    },

    async findPublic(client, place) {
      const groups = await client.faqGroup.findMany({
        where: { ...place, isVisible: true },
        select: {
          title: true,
          faqs: {
            where: { isVisible: true },
            select: { question: true, answerHtml: true },
            orderBy: IN_ORDER,
          },
        },
        orderBy: IN_ORDER,
      });
      return groups.filter((group) => group.faqs.length > 0);
    },
  };
}
