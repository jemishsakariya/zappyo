/**
 * Database queries for blog categories, tags and authors (P4-BE-08). Methods that change data take the
 * caller's transaction. Post counts leave out deleted posts.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import type { PageWindow } from '../../common/http/paginate.js';
import type { MediaAssetUrlFields } from '../../common/media/media-urls.js';

export type Database = DatabaseClient | Transaction;

const LIVE_POSTS = { where: { deletedAt: null } } as const;

export interface BlogCategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  postsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlogTagRow {
  id: string;
  slug: string;
  name: string;
  postsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlogAuthorRow {
  id: string;
  slug: string;
  name: string;
  bio: string;
  avatarMediaId: string | null;
  avatar: MediaAssetUrlFields | null;
  adminUserId: string | null;
  postsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlogCategoryFields {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface BlogTagFields {
  slug: string;
  name: string;
}

export interface BlogAuthorFields {
  slug: string;
  name: string;
  bio: string;
  avatarMediaId: string | null;
  adminUserId: string | null;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type Change<Fields> = { [Field in keyof Fields]?: Fields[Field] | undefined };

const CATEGORY_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { posts: LIVE_POSTS } },
} as const;

const TAG_SELECT = {
  id: true,
  slug: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { posts: { where: { blogPost: { deletedAt: null } } } } },
} as const;

const AUTHOR_SELECT = {
  id: true,
  slug: true,
  name: true,
  bio: true,
  avatarMediaId: true,
  avatarMedia: {
    select: {
      id: true,
      kind: true,
      status: true,
      width: true,
      height: true,
      altText: true,
      variants: true,
    },
  },
  adminUserId: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { posts: LIVE_POSTS } },
} as const;

/** The set fields of a change; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf<Fields extends object>(change: Change<Fields>) {
  return Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
}

/** `?q=`: part of the name or the slug. */
function searchOf(q: string | undefined) {
  return q === undefined
    ? {}
    : {
        OR: [
          { name: { contains: q, mode: 'insensitive' as const } },
          { slug: { contains: q.toLowerCase() } },
        ],
      };
}

function withCount<Row extends { _count: { posts: number } }>({
  _count,
  ...row
}: Row): Omit<Row, '_count'> & { postsCount: number } {
  return { ...row, postsCount: _count.posts };
}

function toAuthorRow({
  avatarMedia,
  ...row
}: Omit<BlogAuthorRow, 'avatar'> & { avatarMedia: MediaAssetUrlFields | null }): BlogAuthorRow {
  return { ...row, avatar: avatarMedia };
}

export interface BlogTaxonomyRepository {
  listCategories(
    q: string | undefined,
    window: PageWindow,
  ): Promise<{ items: BlogCategoryRow[]; total: number }>;
  findCategory(client: Database, id: string): Promise<BlogCategoryRow | null>;
  createCategory(transaction: Transaction, fields: BlogCategoryFields): Promise<{ id: string }>;
  /** Change the row if it still has the `updatedAt` the caller read. */
  updateCategory(
    transaction: Transaction,
    id: string,
    change: Change<BlogCategoryFields>,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Deleted posts keep no category; the category goes. Call only when no live post uses it. */
  deleteCategory(transaction: Transaction, id: string): Promise<void>;

  listTags(
    q: string | undefined,
    window: PageWindow,
  ): Promise<{ items: BlogTagRow[]; total: number }>;
  findTag(client: Database, id: string): Promise<BlogTagRow | null>;
  createTag(transaction: Transaction, fields: BlogTagFields): Promise<{ id: string }>;
  updateTag(
    transaction: Transaction,
    id: string,
    change: Change<BlogTagFields>,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** The tag goes, and with it its links to posts. */
  deleteTag(transaction: Transaction, id: string): Promise<void>;

  listAuthors(
    q: string | undefined,
    window: PageWindow,
  ): Promise<{ items: BlogAuthorRow[]; total: number }>;
  findAuthor(client: Database, id: string): Promise<BlogAuthorRow | null>;
  createAuthor(transaction: Transaction, fields: BlogAuthorFields): Promise<{ id: string }>;
  updateAuthor(
    transaction: Transaction,
    id: string,
    change: Change<BlogAuthorFields>,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Deleted posts keep no author; the author goes. Call only when no live post uses them. */
  deleteAuthor(transaction: Transaction, id: string): Promise<void>;

  existingImageIds(client: Database, mediaIds: readonly string[]): Promise<string[]>;
  adminExists(client: Database, adminUserId: string): Promise<boolean>;
}

export function createBlogTaxonomyRepository(database: DatabaseClient): BlogTaxonomyRepository {
  return {
    async listCategories(q, window) {
      const where = searchOf(q);
      const [rows, total] = await Promise.all([
        database.blogCategory.findMany({
          where,
          select: CATEGORY_SELECT,
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.blogCategory.count({ where }),
      ]);
      return { items: rows.map(withCount), total };
    },

    async findCategory(client, id) {
      const row = await client.blogCategory.findUnique({ where: { id }, select: CATEGORY_SELECT });
      return row === null ? null : withCount(row);
    },

    async createCategory(transaction, fields) {
      return transaction.blogCategory.create({ data: fields, select: { id: true } });
    },

    async updateCategory(transaction, id, change, readUpdatedAt, now) {
      const { count } = await transaction.blogCategory.updateMany({
        where: { id, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async deleteCategory(transaction, id) {
      await transaction.blogPost.updateMany({
        where: { blogCategoryId: id, deletedAt: { not: null } },
        data: { blogCategoryId: null },
      });
      await transaction.blogCategory.delete({ where: { id } });
    },

    async listTags(q, window) {
      const where = searchOf(q);
      const [rows, total] = await Promise.all([
        database.blogTag.findMany({
          where,
          select: TAG_SELECT,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.blogTag.count({ where }),
      ]);
      return { items: rows.map(withCount), total };
    },

    async findTag(client, id) {
      const row = await client.blogTag.findUnique({ where: { id }, select: TAG_SELECT });
      return row === null ? null : withCount(row);
    },

    async createTag(transaction, fields) {
      return transaction.blogTag.create({ data: fields, select: { id: true } });
    },

    async updateTag(transaction, id, change, readUpdatedAt, now) {
      const { count } = await transaction.blogTag.updateMany({
        where: { id, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async deleteTag(transaction, id) {
      await transaction.blogTag.delete({ where: { id } });
    },

    async listAuthors(q, window) {
      const where = searchOf(q);
      const [rows, total] = await Promise.all([
        database.blogAuthor.findMany({
          where,
          select: AUTHOR_SELECT,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.blogAuthor.count({ where }),
      ]);
      return { items: rows.map((row) => toAuthorRow(withCount(row))), total };
    },

    async findAuthor(client, id) {
      const row = await client.blogAuthor.findUnique({ where: { id }, select: AUTHOR_SELECT });
      return row === null ? null : toAuthorRow(withCount(row));
    },

    async createAuthor(transaction, fields) {
      return transaction.blogAuthor.create({ data: fields, select: { id: true } });
    },

    async updateAuthor(transaction, id, change, readUpdatedAt, now) {
      const { count } = await transaction.blogAuthor.updateMany({
        where: { id, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async deleteAuthor(transaction, id) {
      await transaction.blogPost.updateMany({
        where: { authorId: id, deletedAt: { not: null } },
        data: { authorId: null },
      });
      await transaction.blogAuthor.delete({ where: { id } });
    },

    async existingImageIds(client, mediaIds) {
      if (mediaIds.length === 0) {
        return [];
      }
      const found = await client.mediaAsset.findMany({
        where: { id: { in: [...mediaIds] }, deletedAt: null, kind: 'IMAGE' },
        select: { id: true },
      });
      return found.map((asset) => asset.id);
    },

    async adminExists(client, adminUserId) {
      const count = await client.adminUser.count({ where: { id: adminUserId, deletedAt: null } });
      return count === 1;
    },
  };
}
