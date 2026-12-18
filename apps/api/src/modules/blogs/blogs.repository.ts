/**
 * Database queries for blog posts, their tags, related posts and revisions (P4-BE-08), for admins and for the
 * public. Methods that change data take the caller's transaction. Posts in the bin are returned only by the
 * bin's list and `findInBin` (P8-BE-15); they keep their revisions, SEO fields, tags and own related list
 * (BE-0043).
 */
import { jsonColumnValue, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  TableOfContentsEntrySchema,
  type BLOG_POST_SORT_FIELDS,
  type ContentStatus,
  type TableOfContentsEntry,
} from '@zappyo/validation';

import {
  contentJsonOf,
  createRevisionStore,
  type ContentJson,
  type RevisionAuthor,
  type RevisionContent,
  type RevisionRow,
  type RevisionSummaryRow,
} from '../../common/content/revisions.js';
import type { PageWindow } from '../../common/http/paginate.js';
import type { MediaAssetUrlFields } from '../../common/media/media-urls.js';

export type Database = DatabaseClient | Transaction;
export type { RevisionContent, RevisionRow, RevisionSummaryRow };

/** A post as the admin list shows it. */
export interface BlogPostSummaryRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  status: ContentStatus;
  isIndexable: boolean;
  featuredMediaId: string | null;
  featuredMedia: MediaAssetUrlFields | null;
  author: { id: string; slug: string; name: string } | null;
  category: { id: string; slug: string; name: string } | null;
  readingTimeMinutes: number;
  publishedAt: Date | null;
  scheduledPublishAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** When it was moved to the bin; `null` when it is not in the bin. */
  deletedAt: Date | null;
  /** The author of the latest revision. */
  updatedBy: RevisionAuthor | null;
}

export interface BlogPostReferenceRow {
  id: string;
  slug: string;
  title: string;
  status: ContentStatus;
}

/** A post with its content, labels and manual related list. */
export interface BlogPostRow extends BlogPostSummaryRow {
  contentJson: ContentJson;
  contentHtml: string;
  tableOfContents: TableOfContentsEntry[];
  tags: Array<{ id: string; slug: string; name: string }>;
  /** The manual related-posts list, in order; deleted posts left out. */
  relatedPosts: BlogPostReferenceRow[];
  revisionNumber: number;
}

/** The post columns an admin sets, and the two calculated on save. */
export interface BlogPostFields extends RevisionContent {
  slug: string;
  excerpt: string;
  featuredMediaId: string | null;
  authorId: string | null;
  blogCategoryId: string | null;
  isIndexable: boolean;
  tableOfContents: TableOfContentsEntry[];
  readingTimeMinutes: number;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type BlogPostChange = {
  [Field in keyof BlogPostFields]?: BlogPostFields[Field] | undefined;
} & {
  status?: ContentStatus | undefined;
  publishedAt?: Date | undefined;
  scheduledPublishAt?: Date | null | undefined;
};

export interface BlogPostListFilter {
  q?: string | undefined;
  status?: ContentStatus | undefined;
  blogCategoryId?: string | undefined;
  blogTagId?: string | undefined;
  authorId?: string | undefined;
  /** `only`: the posts in the bin instead of the others. */
  deleted: 'exclude' | 'only';
  sort: { field: (typeof BLOG_POST_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

/** A published post on a public list. */
export interface PublicBlogPostCardRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  featuredMedia: { status: string; variants: unknown; altText: string } | null;
  author: { slug: string; name: string } | null;
  category: { slug: string; name: string } | null;
  readingTimeMinutes: number;
  publishedAt: Date;
}

/** A blog category as the public sees it. */
export interface PublicBlogCategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** Published posts in it. */
  postsCount: number;
}

/** A post the public sees: published, with a publication time, not deleted. */
const PUBLISHED_WHERE = {
  status: 'PUBLISHED',
  publishedAt: { not: null },
  deletedAt: null,
} as const;

const MEDIA_URL_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

const SUMMARY_SELECT = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  status: true,
  isIndexable: true,
  featuredMediaId: true,
  featuredMedia: { select: MEDIA_URL_SELECT },
  author: { select: { id: true, slug: true, name: true } },
  blogCategory: { select: { id: true, slug: true, name: true } },
  readingTimeMinutes: true,
  publishedAt: true,
  scheduledPublishAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;

const DETAIL_SELECT = {
  ...SUMMARY_SELECT,
  contentJson: true,
  contentHtml: true,
  tableOfContents: true,
  tags: {
    select: { blogTag: { select: { id: true, slug: true, name: true } } },
    orderBy: { blogTag: { name: 'asc' } },
  },
  related: {
    where: { relatedPost: { deletedAt: null } },
    select: { relatedPost: { select: { id: true, slug: true, title: true, status: true } } },
    orderBy: { sortOrder: 'asc' },
  },
} as const;

const PUBLIC_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  featuredMedia: { select: { status: true, variants: true, altText: true } },
  author: { select: { slug: true, name: true } },
  blogCategory: { select: { slug: true, name: true } },
  readingTimeMinutes: true,
  publishedAt: true,
} as const;

/** The stored table of contents; entries that do not match the contract (an old row) are left out. */
function tableOfContentsOf(value: unknown): TableOfContentsEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    const parsed = TableOfContentsEntrySchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(change: BlogPostChange) {
  const { contentJson, tableOfContents, ...rest } = change;
  const defined = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  );
  return {
    ...defined,
    ...(contentJson === undefined ? {} : { contentJson: jsonColumnValue(contentJson) }),
    ...(tableOfContents === undefined ? {} : { tableOfContents }),
  };
}

function toCardRow({
  blogCategory,
  publishedAt,
  ...row
}: Omit<PublicBlogPostCardRow, 'category' | 'publishedAt'> & {
  blogCategory: PublicBlogPostCardRow['category'];
  publishedAt: Date | null;
}): PublicBlogPostCardRow {
  // Every public read filters on a publication time; the fallback never runs.
  return { ...row, category: blogCategory, publishedAt: publishedAt ?? new Date(0) };
}

export interface BlogPostsRepository {
  list(
    filter: BlogPostListFilter,
    window: PageWindow,
  ): Promise<{ items: BlogPostSummaryRow[]; total: number }>;
  findById(client: Database, postId: string): Promise<BlogPostRow | null>;
  create(transaction: Transaction, fields: BlogPostFields): Promise<{ id: string }>;
  /** Change the post if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    postId: string,
    change: BlogPostChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  replaceTags(transaction: Transaction, postId: string, tagIds: readonly string[]): Promise<void>;
  replaceRelated(
    transaction: Transaction,
    postId: string,
    relatedPostIds: readonly string[],
  ): Promise<void>;
  /** The post goes from every manual related list too. */
  softDelete(transaction: Transaction, postId: string, now: Date): Promise<void>;
  /** A post in the bin, or `null` when there is none with this id there. */
  findInBin(client: Database, postId: string): Promise<BlogPostRow | null>;
  /** Whether a post not in the bin uses this slug. */
  isSlugTaken(client: Database, slug: string): Promise<boolean>;
  /** Takes a post out of the bin as a draft with no schedule (P8-BE-15). */
  restore(transaction: Transaction, postId: string, now: Date): Promise<void>;
  /** Scheduled posts whose time has come, oldest first (P4-BE-09). */
  findDueScheduled(client: Database, now: Date, limit: number): Promise<string[]>;
  addRevision(
    transaction: Transaction,
    postId: string,
    content: RevisionContent,
    adminUserId: string,
  ): Promise<number>;
  listRevisions(
    postId: string,
    window: PageWindow,
  ): Promise<{ items: RevisionSummaryRow[]; total: number }>;
  findRevision(client: Database, postId: string, revisionId: string): Promise<RevisionRow | null>;

  /** How many of these exist: images in the library, authors, categories, tags, posts not deleted. */
  existingImageIds(client: Database, ids: readonly string[]): Promise<string[]>;
  existingAuthorIds(client: Database, ids: readonly string[]): Promise<string[]>;
  existingCategoryIds(client: Database, ids: readonly string[]): Promise<string[]>;
  existingTagIds(client: Database, ids: readonly string[]): Promise<string[]>;
  existingPostIds(client: Database, ids: readonly string[]): Promise<string[]>;

  // Public reads -----------------------------------------------------------------------------------------
  /** Published posts, newest first; `categorySlug` and `tagSlug` narrow them. */
  listPublished(
    filter: { categorySlug?: string | undefined; tagSlug?: string | undefined },
    window: PageWindow,
  ): Promise<{ items: PublicBlogPostCardRow[]; total: number }>;
  findPublishedBySlug(client: Database, slug: string): Promise<BlogPostRow | null>;
  /** These posts as cards, in the order given, published ones only. */
  publishedCards(ids: readonly string[]): Promise<PublicBlogPostCardRow[]>;
  /** The newest published posts of a category, without `exceptPostId`. */
  newestInCategory(
    blogCategoryId: string,
    exceptPostId: string,
    limit: number,
  ): Promise<PublicBlogPostCardRow[]>;
  /** The author's bio and avatar, for the post page. */
  findAuthorProfile(
    authorId: string,
  ): Promise<{ bio: string; avatar: { status: string; variants: unknown } | null } | null>;
  /** Categories with at least one published post, in their order. */
  listPublicCategories(): Promise<PublicBlogCategoryRow[]>;
  findPublicCategory(slug: string): Promise<PublicBlogCategoryRow | null>;
}

export function createBlogPostsRepository(database: DatabaseClient): BlogPostsRepository {
  const revisions = createRevisionStore(database, 'BLOG_POST');

  async function withRevisionFacts<Row extends { id: string }>(
    client: Database,
    rows: readonly Row[],
  ): Promise<Array<Row & { updatedBy: RevisionAuthor | null; revisionNumber: number }>> {
    const latest = await revisions.latest(
      client,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      ...row,
      updatedBy: latest.get(row.id)?.author ?? null,
      revisionNumber: latest.get(row.id)?.revisionNumber ?? 1,
    }));
  }

  /** One post; `where` may ask for one in the bin with `deletedAt: { not: null }`. */
  async function findOne(client: Database, where: object): Promise<BlogPostRow | null> {
    const row = await client.blogPost.findFirst({
      where: { deletedAt: null, ...where },
      select: DETAIL_SELECT,
    });
    if (row === null) {
      return null;
    }
    const [withFacts] = await withRevisionFacts(client, [row]);
    if (withFacts === undefined) {
      return null;
    }
    const { blogCategory, tags, related, contentJson, tableOfContents, ...rest } = withFacts;
    return {
      ...rest,
      category: blogCategory,
      contentJson: contentJsonOf(contentJson),
      tableOfContents: tableOfContentsOf(tableOfContents),
      tags: tags.map((link) => link.blogTag),
      relatedPosts: related.map((link) => link.relatedPost),
    };
  }

  async function idsThatExist(
    ids: readonly string[],
    find: (wanted: string[]) => Promise<Array<{ id: string }>>,
  ): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    return (await find([...ids])).map((row) => row.id);
  }

  async function publicCategoryCount(blogCategoryIds: readonly string[]) {
    const counts = await database.blogPost.groupBy({
      by: ['blogCategoryId'],
      where: { ...PUBLISHED_WHERE, blogCategoryId: { in: [...blogCategoryIds] } },
      _count: { _all: true },
    });
    return new Map(counts.map((count) => [count.blogCategoryId, count._count._all]));
  }

  return {
    async list({ q, status, blogCategoryId, blogTagId, authorId, deleted, sort }, window) {
      const where = {
        deletedAt: deleted === 'only' ? { not: null } : null,
        ...(status === undefined ? {} : { status }),
        ...(blogCategoryId === undefined ? {} : { blogCategoryId }),
        ...(authorId === undefined ? {} : { authorId }),
        ...(blogTagId === undefined ? {} : { tags: { some: { blogTagId } } }),
        ...(q === undefined
          ? {}
          : {
              OR: [
                { title: { contains: q, mode: 'insensitive' as const } },
                { slug: { contains: q.toLowerCase() } },
              ],
            }),
      };
      const [rows, total] = await Promise.all([
        database.blogPost.findMany({
          where,
          select: SUMMARY_SELECT,
          // Posts never published sort last when sorted by publication time, either way.
          orderBy: [
            sort.field === 'publishedAt'
              ? { publishedAt: { sort: sort.direction, nulls: 'last' as const } }
              : { [sort.field]: sort.direction },
            { id: 'asc' as const },
          ],
          skip: window.skip,
          take: window.take,
        }),
        database.blogPost.count({ where }),
      ]);
      const items = (await withRevisionFacts(database, rows)).map(
        ({ revisionNumber: _revisionNumber, blogCategory, ...row }) => ({
          ...row,
          category: blogCategory,
        }),
      );
      return { items, total };
    },

    async findById(client, postId) {
      return findOne(client, { id: postId });
    },

    async create(transaction, { contentJson, tableOfContents, ...fields }) {
      return transaction.blogPost.create({
        data: { ...fields, tableOfContents, contentJson: jsonColumnValue(contentJson) },
        select: { id: true },
      });
    },

    async update(transaction, postId, change, readUpdatedAt, now) {
      const { count } = await transaction.blogPost.updateMany({
        where: { id: postId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async replaceTags(transaction, postId, tagIds) {
      await transaction.blogPostTag.deleteMany({ where: { blogPostId: postId } });
      if (tagIds.length > 0) {
        await transaction.blogPostTag.createMany({
          data: tagIds.map((blogTagId) => ({ blogPostId: postId, blogTagId })),
        });
      }
    },

    async replaceRelated(transaction, postId, relatedPostIds) {
      await transaction.blogPostRelated.deleteMany({ where: { blogPostId: postId } });
      if (relatedPostIds.length > 0) {
        await transaction.blogPostRelated.createMany({
          data: relatedPostIds.map((relatedPostId, index) => ({
            blogPostId: postId,
            relatedPostId,
            sortOrder: index,
          })),
        });
      }
    },

    async findDueScheduled(client, now, limit) {
      const rows = await client.blogPost.findMany({
        where: { status: 'SCHEDULED', scheduledPublishAt: { lte: now }, deletedAt: null },
        orderBy: [{ scheduledPublishAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async softDelete(transaction, postId, now) {
      await transaction.blogPostRelated.deleteMany({ where: { relatedPostId: postId } });
      // `updatedAt` too: the bin lists the newest moved first by it.
      await transaction.blogPost.update({
        where: { id: postId },
        data: { deletedAt: now, updatedAt: now },
      });
    },

    async findInBin(client, postId) {
      return findOne(client, { id: postId, deletedAt: { not: null } });
    },

    async isSlugTaken(client, slug) {
      return (await client.blogPost.count({ where: { slug, deletedAt: null } })) > 0;
    },

    async restore(transaction, postId, now) {
      await transaction.blogPost.update({
        where: { id: postId },
        data: { deletedAt: null, status: 'DRAFT', scheduledPublishAt: null, updatedAt: now },
      });
    },

    async addRevision(transaction, postId, content, adminUserId) {
      return revisions.add(transaction, postId, content, adminUserId);
    },

    async listRevisions(postId, window) {
      return revisions.list(postId, window);
    },

    async findRevision(client, postId, revisionId) {
      return revisions.find(client, postId, revisionId);
    },

    async existingImageIds(client, ids) {
      return idsThatExist(ids, async (wanted) =>
        client.mediaAsset.findMany({
          where: { id: { in: wanted }, deletedAt: null, kind: 'IMAGE' },
          select: { id: true },
        }),
      );
    },

    async existingAuthorIds(client, ids) {
      return idsThatExist(ids, async (wanted) =>
        client.blogAuthor.findMany({ where: { id: { in: wanted } }, select: { id: true } }),
      );
    },

    async existingCategoryIds(client, ids) {
      return idsThatExist(ids, async (wanted) =>
        client.blogCategory.findMany({ where: { id: { in: wanted } }, select: { id: true } }),
      );
    },

    async existingTagIds(client, ids) {
      return idsThatExist(ids, async (wanted) =>
        client.blogTag.findMany({ where: { id: { in: wanted } }, select: { id: true } }),
      );
    },

    async existingPostIds(client, ids) {
      return idsThatExist(ids, async (wanted) =>
        client.blogPost.findMany({
          where: { id: { in: wanted }, deletedAt: null },
          select: { id: true },
        }),
      );
    },

    async listPublished({ categorySlug, tagSlug }, window) {
      const where = {
        ...PUBLISHED_WHERE,
        ...(categorySlug === undefined ? {} : { blogCategory: { slug: categorySlug } }),
        ...(tagSlug === undefined ? {} : { tags: { some: { blogTag: { slug: tagSlug } } } }),
      };
      const [rows, total] = await Promise.all([
        database.blogPost.findMany({
          where,
          select: PUBLIC_CARD_SELECT,
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.blogPost.count({ where }),
      ]);
      return { items: rows.map(toCardRow), total };
    },

    async findPublishedBySlug(client, slug) {
      return findOne(client, { slug, status: 'PUBLISHED', publishedAt: { not: null } });
    },

    async publishedCards(ids) {
      if (ids.length === 0) {
        return [];
      }
      const rows = await database.blogPost.findMany({
        where: { ...PUBLISHED_WHERE, id: { in: [...ids] } },
        select: PUBLIC_CARD_SELECT,
      });
      const byId = new Map(rows.map((row) => [row.id, toCardRow(row)]));
      return ids.flatMap((id) => {
        const card = byId.get(id);
        return card === undefined ? [] : [card];
      });
    },

    async newestInCategory(blogCategoryId, exceptPostId, limit) {
      const rows = await database.blogPost.findMany({
        where: { ...PUBLISHED_WHERE, blogCategoryId, id: { not: exceptPostId } },
        select: PUBLIC_CARD_SELECT,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        take: limit,
      });
      return rows.map(toCardRow);
    },

    async findAuthorProfile(authorId) {
      const row = await database.blogAuthor.findUnique({
        where: { id: authorId },
        select: { bio: true, avatarMedia: { select: { status: true, variants: true } } },
      });
      return row === null ? null : { bio: row.bio, avatar: row.avatarMedia };
    },

    async listPublicCategories() {
      const categories = await database.blogCategory.findMany({
        select: { id: true, slug: true, name: true, description: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      });
      const counts = await publicCategoryCount(categories.map((category) => category.id));
      return categories.flatMap((category) => {
        const postsCount = counts.get(category.id) ?? 0;
        return postsCount === 0 ? [] : [{ ...category, postsCount }];
      });
    },

    async findPublicCategory(slug) {
      const category = await database.blogCategory.findUnique({
        where: { slug },
        select: { id: true, slug: true, name: true, description: true },
      });
      if (category === null) {
        return null;
      }
      const counts = await publicCategoryCount([category.id]);
      return { ...category, postsCount: counts.get(category.id) ?? 0 };
    },
  };
}
