/**
 * Blog categories, tags and authors for admins (P4-BE-08; kyp/backend/api-design.md, blogs).
 *
 * Rules:
 * - A slug left out is made from the name. Slugs are unique within each list (`409 SLUG_TAKEN`).
 * - A blog category has a public page at `/blog/category/{slug}` from the start, so a new slug leaves a 301
 *   from the old address, and a new category takes its address back from an automatic redirect.
 * - A category or author still used by a post that is not deleted cannot be deleted (`422`); deleted posts
 *   let go of it first. A tag is deleted with its links to posts.
 * - An author's avatar must be an image in the media library; the linked admin must exist.
 * - Every change checks the `updatedAt` the form loaded and is audit-logged in its own transaction.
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
  publicPaths,
  type AdminBlogAuthor,
  type AdminBlogCategory,
  type AdminBlogTag,
  type CacheTag,
  type CreateBlogAuthorBody,
  type CreateBlogCategoryBody,
  type CreateBlogTagBody,
  type ListBlogTaxonomyQuery,
  type UpdateBlogAuthorBody,
  type UpdateBlogCategoryBody,
  type UpdateBlogTagBody,
} from '@zappyo/validation';

import type { AuditAction, AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { recordMovedPath, releasePath } from '../seo/index.js';
import {
  taxonomyAuditSnapshot,
  toAdminBlogAuthor,
  toAdminBlogCategory,
  toAdminBlogTag,
} from './blog-taxonomy.mapper.js';
import type {
  BlogAuthorRow,
  BlogCategoryRow,
  BlogTagRow,
  BlogTaxonomyRepository,
  Database,
} from './blog-taxonomy.repository.js';
import { tagsForBlogCategoryChange, tagsForBlogLabelChange } from './blogs.cache-tags.js';

export interface BlogTaxonomyService {
  listCategories(query: ListBlogTaxonomyQuery): Promise<Page<AdminBlogCategory>>;
  createCategory(
    actor: AdminSessionContext,
    body: CreateBlogCategoryBody,
    context: RequestContext,
  ): Promise<AdminBlogCategory>;
  updateCategory(
    actor: AdminSessionContext,
    blogCategoryId: string,
    body: UpdateBlogCategoryBody,
    context: RequestContext,
  ): Promise<AdminBlogCategory>;
  removeCategory(
    actor: AdminSessionContext,
    blogCategoryId: string,
    context: RequestContext,
  ): Promise<void>;

  listTags(query: ListBlogTaxonomyQuery): Promise<Page<AdminBlogTag>>;
  createTag(
    actor: AdminSessionContext,
    body: CreateBlogTagBody,
    context: RequestContext,
  ): Promise<AdminBlogTag>;
  updateTag(
    actor: AdminSessionContext,
    blogTagId: string,
    body: UpdateBlogTagBody,
    context: RequestContext,
  ): Promise<AdminBlogTag>;
  removeTag(actor: AdminSessionContext, blogTagId: string, context: RequestContext): Promise<void>;

  listAuthors(query: ListBlogTaxonomyQuery): Promise<Page<AdminBlogAuthor>>;
  createAuthor(
    actor: AdminSessionContext,
    body: CreateBlogAuthorBody,
    context: RequestContext,
  ): Promise<AdminBlogAuthor>;
  updateAuthor(
    actor: AdminSessionContext,
    authorId: string,
    body: UpdateBlogAuthorBody,
    context: RequestContext,
  ): Promise<AdminBlogAuthor>;
  removeAuthor(
    actor: AdminSessionContext,
    authorId: string,
    context: RequestContext,
  ): Promise<void>;
}

export interface BlogTaxonomyServiceDependencies {
  database: DatabaseClient;
  repository: BlogTaxonomyRepository;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

const STALE_MESSAGE = 'Someone else changed this. Reload and try again.';

/** The slug to use: the one typed, else one made from the name. */
function slugFor(slug: string | undefined, name: string): string {
  const chosen = slug ?? createSlug(name);
  if (chosen === '') {
    throw new ValidationError(
      'VALIDATION_ERROR',
      'The name gives no slug. Type a slug with letters or digits.',
    );
  }
  return chosen;
}

/** Refuses a change made on an older copy than the one stored. */
function checkLoaded(row: { updatedAt: Date }, loadedUpdatedAt: string): void {
  if (loadedUpdatedAt !== row.updatedAt.toISOString()) {
    throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
  }
}

function found<Row>(row: Row | null, message: string): Row {
  if (row === null) {
    throw new NotFoundError('NOT_FOUND', message);
  }
  return row;
}

export function createBlogTaxonomyService({
  database,
  repository,
  audit,
  clock,
  cacheInvalidator,
  publicUrls,
}: BlogTaxonomyServiceDependencies): BlogTaxonomyService {
  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(
    what: string,
    write: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', `Another ${what} already uses this slug.`);
      }
      throw error;
    }
  }

  async function record(
    transaction: Transaction,
    actor: AdminSessionContext,
    entry: {
      action: AuditAction;
      entityType: 'blog_category' | 'blog_tag' | 'blog_author';
      entityId: string;
      summary: string;
      before: BlogCategoryRow | BlogTagRow | BlogAuthorRow | null;
      after: BlogCategoryRow | BlogTagRow | BlogAuthorRow | null;
    },
    context: RequestContext,
  ): Promise<void> {
    const { before, after, ...rest } = entry;
    await audit.record(
      {
        ...rest,
        adminUserId: actor.adminUserId,
        details: {
          ...(before === null ? {} : { before: taxonomyAuditSnapshot(before) }),
          ...(after === null ? {} : { after: taxonomyAuditSnapshot(after) }),
        },
        context,
      },
      transaction,
    );
  }

  async function refresh(tags: CacheTag[], context: RequestContext): Promise<void> {
    await cacheInvalidator.invalidate(tags, context);
  }

  async function loadCategory(client: Database, id: string): Promise<BlogCategoryRow> {
    return found(await repository.findCategory(client, id), 'This blog category does not exist.');
  }

  async function loadTag(client: Database, id: string): Promise<BlogTagRow> {
    return found(await repository.findTag(client, id), 'This blog tag does not exist.');
  }

  async function loadAuthor(client: Database, id: string): Promise<BlogAuthorRow> {
    return found(await repository.findAuthor(client, id), 'This author does not exist.');
  }

  /** The avatar must be a library image and the admin must exist; `undefined` is not checked. */
  async function checkAuthorLinks(
    client: Database,
    avatarMediaId: string | null | undefined,
    adminUserId: string | null | undefined,
  ): Promise<void> {
    if (typeof avatarMediaId === 'string') {
      const images = await repository.existingImageIds(client, [avatarMediaId]);
      if (images.length !== 1) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The chosen avatar is not an image in the media library.',
        );
      }
    }
    if (typeof adminUserId === 'string' && !(await repository.adminExists(client, adminUserId))) {
      throw new ValidationError('VALIDATION_ERROR', 'The chosen admin does not exist.');
    }
  }

  return {
    // Categories ------------------------------------------------------------------------------------------

    async listCategories(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.listCategories(query.q, window);
        return { items: items.map(toAdminBlogCategory), total };
      });
    },

    async createCategory(actor, body, context) {
      const slug = slugFor(body.slug, body.name);
      const created = await runInTransaction(database, async (transaction) => {
        // The category's page is public at once: an automatic redirect from its address goes.
        await releasePath(transaction, publicPaths.blogCategory(slug));
        const { id } = await withSlugCheck('blog category', async () =>
          repository.createCategory(transaction, {
            slug,
            name: body.name,
            description: body.description,
            sortOrder: body.sortOrder,
          }),
        );
        const created = await loadCategory(transaction, id);
        await record(
          transaction,
          actor,
          {
            action: 'blog_categories.created',
            entityType: 'blog_category',
            entityId: id,
            summary: `Created blog category ${created.name}`,
            before: null,
            after: created,
          },
          context,
        );
        return created;
      });
      await refresh(tagsForBlogCategoryChange(null, created), context);
      return toAdminBlogCategory(created);
    },

    async updateCategory(actor, blogCategoryId, { updatedAt, ...change }, context) {
      const { before, after } = await runInTransaction(database, async (transaction) => {
        const before = await loadCategory(transaction, blogCategoryId);
        checkLoaded(before, updatedAt);
        const saved = await withSlugCheck('blog category', async () =>
          repository.updateCategory(
            transaction,
            blogCategoryId,
            change,
            before.updatedAt,
            clock.now(),
          ),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadCategory(transaction, blogCategoryId);
        // Blog categories are always public: a new slug leaves a 301 from the old address (P4-BE-03).
        await recordMovedPath(
          transaction,
          publicPaths.blogCategory(before.slug),
          publicPaths.blogCategory(after.slug),
        );
        await record(
          transaction,
          actor,
          {
            action: 'blog_categories.updated',
            entityType: 'blog_category',
            entityId: blogCategoryId,
            summary: `Changed blog category ${after.name}`,
            before,
            after,
          },
          context,
        );
        return { before, after };
      });
      await refresh(tagsForBlogCategoryChange(before, after), context);
      return toAdminBlogCategory(after);
    },

    async removeCategory(actor, blogCategoryId, context) {
      const removed = await runInTransaction(database, async (transaction) => {
        const category = await loadCategory(transaction, blogCategoryId);
        if (category.postsCount > 0) {
          throw new BusinessRuleError(
            'BLOG_CATEGORY_HAS_POSTS',
            'Posts still use this category. Move them to another category first.',
          );
        }
        await repository.deleteCategory(transaction, blogCategoryId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_categories.deleted',
            entityType: 'blog_category',
            entityId: blogCategoryId,
            summary: `Deleted blog category ${category.name}`,
            before: category,
            after: null,
          },
          context,
        );
        return category;
      });
      await refresh(tagsForBlogCategoryChange(removed, null), context);
    },

    // Tags ------------------------------------------------------------------------------------------------

    async listTags(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.listTags(query.q, window);
        return { items: items.map(toAdminBlogTag), total };
      });
    },

    async createTag(actor, body, context) {
      const slug = slugFor(body.slug, body.name);
      const created = await runInTransaction(database, async (transaction) => {
        const { id } = await withSlugCheck('blog tag', async () =>
          repository.createTag(transaction, { slug, name: body.name }),
        );
        const created = await loadTag(transaction, id);
        await record(
          transaction,
          actor,
          {
            action: 'blog_tags.created',
            entityType: 'blog_tag',
            entityId: id,
            summary: `Created blog tag ${created.name}`,
            before: null,
            after: created,
          },
          context,
        );
        return created;
      });
      return toAdminBlogTag(created);
    },

    async updateTag(actor, blogTagId, { updatedAt, ...change }, context) {
      const after = await runInTransaction(database, async (transaction) => {
        const before = await loadTag(transaction, blogTagId);
        checkLoaded(before, updatedAt);
        const saved = await withSlugCheck('blog tag', async () =>
          repository.updateTag(transaction, blogTagId, change, before.updatedAt, clock.now()),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadTag(transaction, blogTagId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_tags.updated',
            entityType: 'blog_tag',
            entityId: blogTagId,
            summary: `Changed blog tag ${after.name}`,
            before,
            after,
          },
          context,
        );
        return after;
      });
      await refresh(tagsForBlogLabelChange(), context);
      return toAdminBlogTag(after);
    },

    async removeTag(actor, blogTagId, context) {
      await runInTransaction(database, async (transaction) => {
        const tag = await loadTag(transaction, blogTagId);
        await repository.deleteTag(transaction, blogTagId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_tags.deleted',
            entityType: 'blog_tag',
            entityId: blogTagId,
            summary: `Deleted blog tag ${tag.name}`,
            before: tag,
            after: null,
          },
          context,
        );
      });
      await refresh(tagsForBlogLabelChange(), context);
    },

    // Authors ---------------------------------------------------------------------------------------------

    async listAuthors(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.listAuthors(query.q, window);
        return { items: items.map((row) => toAdminBlogAuthor(row, publicUrls)), total };
      });
    },

    async createAuthor(actor, body, context) {
      const slug = slugFor(body.slug, body.name);
      const created = await runInTransaction(database, async (transaction) => {
        await checkAuthorLinks(transaction, body.avatarMediaId, body.adminUserId);
        const { id } = await withSlugCheck('author', async () =>
          repository.createAuthor(transaction, {
            slug,
            name: body.name,
            bio: body.bio,
            avatarMediaId: body.avatarMediaId,
            adminUserId: body.adminUserId,
          }),
        );
        const created = await loadAuthor(transaction, id);
        await record(
          transaction,
          actor,
          {
            action: 'blog_authors.created',
            entityType: 'blog_author',
            entityId: id,
            summary: `Created author ${created.name}`,
            before: null,
            after: created,
          },
          context,
        );
        return created;
      });
      return toAdminBlogAuthor(created, publicUrls);
    },

    async updateAuthor(actor, authorId, { updatedAt, ...change }, context) {
      const after = await runInTransaction(database, async (transaction) => {
        const before = await loadAuthor(transaction, authorId);
        checkLoaded(before, updatedAt);
        await checkAuthorLinks(transaction, change.avatarMediaId, change.adminUserId);
        const saved = await withSlugCheck('author', async () =>
          repository.updateAuthor(transaction, authorId, change, before.updatedAt, clock.now()),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadAuthor(transaction, authorId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_authors.updated',
            entityType: 'blog_author',
            entityId: authorId,
            summary: `Changed author ${after.name}`,
            before,
            after,
          },
          context,
        );
        return after;
      });
      await refresh(tagsForBlogLabelChange(), context);
      return toAdminBlogAuthor(after, publicUrls);
    },

    async removeAuthor(actor, authorId, context) {
      await runInTransaction(database, async (transaction) => {
        const author = await loadAuthor(transaction, authorId);
        if (author.postsCount > 0) {
          throw new BusinessRuleError(
            'BLOG_AUTHOR_HAS_POSTS',
            'Posts are still written by this author. Choose another author for them first.',
          );
        }
        await repository.deleteAuthor(transaction, authorId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_authors.deleted',
            entityType: 'blog_author',
            entityId: authorId,
            summary: `Deleted author ${author.name}`,
            before: author,
            after: null,
          },
          context,
        );
      });
      await refresh(tagsForBlogLabelChange(), context);
    },
  };
}
