/**
 * Blog posts for admins: list, read, create, edit, publish, unpublish, revisions, delete, preview tokens
 * (P4-BE-08; kyp/backend/api-design.md, blogs). A post follows the CMS page model (P4-BE-06).
 *
 * Rules:
 * - A post lives at `/blog/{slug}`, so its slug may not be `category` or `page`.
 * - A new post is a draft. Publish and unpublish are actions of their own; an edit never changes the status.
 *   The first publication sets `publishedAt`; unpublishing keeps it.
 * - The content is sanitised on save, and the reading time and table of contents are calculated from the
 *   cleaned HTML. Every save (create, edit, restore) keeps a revision; restoring saves it again as the newest.
 * - The featured image must be a library image; the author, category and tags must exist; a related post must
 *   exist, not be deleted and not be the post itself.
 * - Every change checks the `updatedAt` the form loaded and is audit-logged in its own transaction.
 * - Delete moves the post to the bin (a soft delete), so the slug becomes free again; the post leaves every
 *   other post's related list, and keeps its own revisions, SEO fields, tags and related list (BE-0043). A
 *   restore (P8-BE-15) brings it back as a draft with no schedule, as it was off the website while in the bin;
 *   a slug a live post uses now, or one the blog took for itself, is refused with `409 SLUG_TAKEN` and
 *   nothing changes.
 * - Scheduling (P4-BE-09) sets a future time on a post that is not published; the worker's minute job
 *   publishes it through `publishScheduled`, which checks again that the post is still scheduled and due, so
 *   a post unpublished or published by hand meanwhile is left alone, and a second run publishes nothing.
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
  BLOG_POST_SORT_FIELDS,
  cacheTags,
  isReservedBlogPostSlug,
  parseSort,
  publicPaths,
  type AdminBlogPost,
  type AdminBlogPostSummary,
  type ContentActionBody,
  type ContentPreviewToken,
  type ContentRevision,
  type ContentRevisionSummary,
  type CreateBlogPostBody,
  type ListBlogPostsQuery,
  type ListContentRevisionsQuery,
  type ScheduleContentBody,
  type ScheduledContentPublishResult,
  type UpdateBlogPostBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ContentPreviewTokens } from '../../common/content/content-preview-tokens.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { changePublicPath, releasePath } from '../seo/index.js';
import { tagsForBlogPostChange } from './blogs.cache-tags.js';
import {
  auditSnapshot,
  cacheFactsOf,
  toAdminBlogPost,
  toAdminBlogPostSummary,
  toBlogPostRevision,
  toBlogPostRevisionSummary,
} from './blogs.mapper.js';
import type {
  BlogPostChange,
  BlogPostRow,
  BlogPostsRepository,
  Database,
} from './blogs.repository.js';
import { readingTimeMinutes, tableOfContents } from './blogs.rules.js';

export interface BlogPostsService {
  list(query: ListBlogPostsQuery): Promise<Page<AdminBlogPostSummary>>;
  get(postId: string): Promise<AdminBlogPost>;
  create(
    actor: AdminSessionContext,
    body: CreateBlogPostBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  update(
    actor: AdminSessionContext,
    postId: string,
    body: UpdateBlogPostBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  publish(
    actor: AdminSessionContext,
    postId: string,
    body: ContentActionBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  unpublish(
    actor: AdminSessionContext,
    postId: string,
    body: ContentActionBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  /** Publish at a set time (P4-BE-09). */
  schedule(
    actor: AdminSessionContext,
    postId: string,
    body: ScheduleContentBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  /** Publishes the scheduled posts whose time has come; run every minute by the worker. */
  publishScheduled(context: RequestContext): Promise<ScheduledContentPublishResult>;
  listRevisions(
    postId: string,
    query: ListContentRevisionsQuery,
  ): Promise<Page<ContentRevisionSummary>>;
  getRevision(postId: string, revisionId: string): Promise<ContentRevision>;
  restoreRevision(
    actor: AdminSessionContext,
    postId: string,
    revisionId: string,
    body: ContentActionBody,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  remove(actor: AdminSessionContext, postId: string, context: RequestContext): Promise<void>;
  /** Takes a post out of the bin as a draft (P8-BE-15). */
  restore(
    actor: AdminSessionContext,
    postId: string,
    context: RequestContext,
  ): Promise<AdminBlogPost>;
  /** A short-lived token that lets the website show this post as it is now (P4-BE-07). */
  issuePreviewToken(
    actor: AdminSessionContext,
    postId: string,
    context: RequestContext,
  ): Promise<ContentPreviewToken>;
}

export interface BlogPostsServiceDependencies {
  database: DatabaseClient;
  repository: BlogPostsRepository;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate' | 'combine'>;
  previewTokens: Pick<ContentPreviewTokens, 'issue'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

/** The references a create or edit sets; `undefined` keeps the stored one. */
interface References {
  featuredMediaId?: string | null | undefined;
  authorId?: string | null | undefined;
  blogCategoryId?: string | null | undefined;
  tagIds?: readonly string[] | undefined;
  relatedPostIds?: readonly string[] | undefined;
}

type PostAction =
  | 'blog_posts.updated'
  | 'blog_posts.published'
  | 'blog_posts.unpublished'
  | 'blog_posts.scheduled'
  | 'blog_posts.revision_restored';

const NOT_FOUND_MESSAGE = 'This post does not exist.';
const SLUG_TAKEN_ON_RESTORE_MESSAGE =
  'Another post now uses this slug. Change that post’s slug first, then restore this one.';
const RESERVED_ON_RESTORE_MESSAGE =
  'The blog now uses this address itself, so the post cannot come back with this slug.';
const STALE_MESSAGE = 'Someone else changed this post. Reload and try again.';
/** Scheduled posts published per run; the rest wait for the next minute. */
const SCHEDULED_BATCH = 50;

/** The cleaned content with what its save calculates. */
function contentFields(cleanHtml: string): {
  contentHtml: string;
  readingTimeMinutes: number;
  tableOfContents: ReturnType<typeof tableOfContents>;
} {
  return {
    contentHtml: cleanHtml,
    readingTimeMinutes: readingTimeMinutes(cleanHtml),
    tableOfContents: tableOfContents(cleanHtml),
  };
}

export function createBlogPostsService({
  database,
  repository,
  sanitizeHtml,
  audit,
  clock,
  cacheInvalidator,
  previewTokens,
  publicUrls,
}: BlogPostsServiceDependencies): BlogPostsService {
  /** Call after the commit: the website's blog pages follow at once. */
  async function refresh(
    before: BlogPostRow | null,
    after: BlogPostRow | null,
    context: RequestContext,
  ): Promise<void> {
    const tags = tagsForBlogPostChange(
      before === null ? null : cacheFactsOf(before),
      after === null ? null : cacheFactsOf(after),
    );
    await cacheInvalidator.invalidate(tags, context);
  }

  async function loadPost(client: Database, postId: string): Promise<BlogPostRow> {
    const row = await repository.findById(client, postId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', 'Another post already uses this slug.');
      }
      throw error;
    }
  }

  /** Refuses references that do not exist, a non-image, and a post related to itself. */
  async function checkReferences(
    client: Database,
    postId: string | null,
    references: References,
  ): Promise<void> {
    const one = (id: string | null | undefined): string[] => (typeof id === 'string' ? [id] : []);
    const related = references.relatedPostIds ?? [];
    if (postId !== null && related.includes(postId)) {
      throw new ValidationError('VALIDATION_ERROR', 'A post cannot be related to itself.');
    }
    const checks: Array<{
      wanted: readonly string[];
      find: (ids: readonly string[]) => Promise<string[]>;
      message: string;
    }> = [
      {
        wanted: one(references.featuredMediaId),
        find: async (ids) => repository.existingImageIds(client, ids),
        message: 'The featured image is not an image in the media library.',
      },
      {
        wanted: one(references.authorId),
        find: async (ids) => repository.existingAuthorIds(client, ids),
        message: 'The chosen author does not exist.',
      },
      {
        wanted: one(references.blogCategoryId),
        find: async (ids) => repository.existingCategoryIds(client, ids),
        message: 'The chosen category does not exist.',
      },
      {
        wanted: references.tagIds ?? [],
        find: async (ids) => repository.existingTagIds(client, ids),
        message: 'One of the chosen tags does not exist.',
      },
      {
        wanted: related,
        find: async (ids) => repository.existingPostIds(client, ids),
        message: 'One of the related posts does not exist.',
      },
    ];
    for (const { wanted, find, message } of checks) {
      if (wanted.length > 0 && (await find(wanted)).length !== wanted.length) {
        throw new ValidationError('VALIDATION_ERROR', message);
      }
    }
  }

  async function record(
    transaction: Transaction,
    actor: AdminSessionContext,
    entry: {
      action: PostAction | 'blog_posts.created' | 'blog_posts.deleted' | 'blog_posts.restored';
      postId: string;
      summary: string;
      details: Record<string, unknown>;
    },
    context: RequestContext,
  ): Promise<void> {
    await audit.record(
      {
        adminUserId: actor.adminUserId,
        action: entry.action,
        entityType: 'blog_post',
        entityId: entry.postId,
        summary: entry.summary,
        details: entry.details,
        context,
      },
      transaction,
    );
  }

  /**
   * Saves a change made on the copy the form loaded (with new tag and related lists when given), keeps a
   * revision when the content may have changed, moves the post's address when its slug changed, and
   * audit-logs it. Returns the post before and after.
   */
  async function change(
    actor: AdminSessionContext,
    postId: string,
    loadedUpdatedAt: string,
    context: RequestContext,
    plan: (before: BlogPostRow) => {
      change: BlogPostChange;
      tagIds?: readonly string[] | undefined;
      relatedPostIds?: readonly string[] | undefined;
      saveRevision: boolean;
      action: PostAction;
      summary: string;
      details?: Record<string, unknown>;
    },
  ): Promise<{ before: BlogPostRow; after: BlogPostRow }> {
    return runInTransaction(database, async (transaction) => {
      const before = await loadPost(transaction, postId);
      if (loadedUpdatedAt !== before.updatedAt.toISOString()) {
        throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
      }
      const { change, tagIds, relatedPostIds, saveRevision, action, summary, details } =
        plan(before);
      await checkReferences(transaction, postId, { ...change, tagIds, relatedPostIds });
      const saved = await withSlugCheck(async () =>
        repository.update(transaction, postId, change, before.updatedAt, clock.now()),
      );
      if (!saved) {
        throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
      }
      if (tagIds !== undefined) {
        await repository.replaceTags(transaction, postId, tagIds);
      }
      if (relatedPostIds !== undefined) {
        await repository.replaceRelated(transaction, postId, relatedPostIds);
      }
      if (saveRevision) {
        const written = await loadPost(transaction, postId);
        await repository.addRevision(transaction, postId, written, actor.adminUserId);
      }
      const after = await loadPost(transaction, postId);
      // A published post leaves a 301 from its old address (P4-BE-03).
      await changePublicPath(transaction, {
        oldPath: publicPaths.blogPost(before.slug),
        newPath: publicPaths.blogPost(after.slug),
        wasPublic: before.status === 'PUBLISHED',
      });
      await record(
        transaction,
        actor,
        {
          action,
          postId,
          summary: `${summary} ${after.title}`,
          details: { ...details, before: auditSnapshot(before), after: auditSnapshot(after) },
        },
        context,
      );
      return { before, after };
    });
  }

  /**
   * Publishes one scheduled post if it is still scheduled and due, with the same change, audit entry and
   * refresh as the publish button (no admin: the schedule did it). `null` when there is nothing to do, or
   * another change got there first.
   */
  async function publishIfDue(
    postId: string,
    now: Date,
    context: RequestContext,
  ): Promise<BlogPostRow | null> {
    const outcome = await runInTransaction(database, async (transaction) => {
      const before = await repository.findById(transaction, postId);
      if (
        before?.status !== 'SCHEDULED' ||
        before.scheduledPublishAt === null ||
        before.scheduledPublishAt > now
      ) {
        return null;
      }
      const saved = await repository.update(
        transaction,
        postId,
        { status: 'PUBLISHED', publishedAt: before.publishedAt ?? now, scheduledPublishAt: null },
        before.updatedAt,
        now,
      );
      if (!saved) {
        return null;
      }
      const after = await loadPost(transaction, postId);
      await audit.record(
        {
          adminUserId: null,
          action: 'blog_posts.published',
          entityType: 'blog_post',
          entityId: postId,
          summary: `Published post ${after.title} as scheduled`,
          details: { scheduled: true, before: auditSnapshot(before), after: auditSnapshot(after) },
          context,
        },
        transaction,
      );
      return { before, after };
    });
    if (outcome === null) {
      return null;
    }
    await refresh(outcome.before, outcome.after, context);
    return outcome.after;
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            q: query.q,
            status: query.status,
            blogCategoryId: query.blogCategoryId,
            blogTagId: query.blogTagId,
            authorId: query.authorId,
            deleted: query.deleted,
            sort: parseSort(query.sort, BLOG_POST_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map((row) => toAdminBlogPostSummary(row, publicUrls)), total };
      });
    },

    async get(postId) {
      return toAdminBlogPost(await loadPost(database, postId), publicUrls);
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.title);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The title gives no slug. Type a slug with letters or digits.',
        );
      }
      if (isReservedBlogPostSlug(slug)) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The blog uses this address itself. Choose another slug.',
        );
      }
      const created = await runInTransaction(database, async (transaction) => {
        await checkReferences(transaction, null, body);
        await releasePath(transaction, publicPaths.blogPost(slug));
        const fields = {
          slug,
          title: body.title,
          excerpt: body.excerpt,
          contentJson: body.contentJson,
          ...contentFields(sanitizeHtml(body.contentHtml)),
          featuredMediaId: body.featuredMediaId,
          authorId: body.authorId,
          blogCategoryId: body.blogCategoryId,
          isIndexable: body.isIndexable,
        };
        const { id } = await withSlugCheck(async () => repository.create(transaction, fields));
        await repository.replaceTags(transaction, id, body.tagIds);
        await repository.replaceRelated(transaction, id, body.relatedPostIds);
        await repository.addRevision(transaction, id, fields, actor.adminUserId);
        const created = await loadPost(transaction, id);
        await record(
          transaction,
          actor,
          {
            action: 'blog_posts.created',
            postId: id,
            summary: `Created post ${created.title}`,
            details: { after: auditSnapshot(created) },
          },
          context,
        );
        return created;
      });
      await refresh(null, created, context);
      return toAdminBlogPost(created, publicUrls);
    },

    async update(
      actor,
      postId,
      { updatedAt, contentHtml, tagIds, relatedPostIds, ...fields },
      context,
    ) {
      const { before, after } = await change(actor, postId, updatedAt, context, () => ({
        change: {
          ...fields,
          ...(contentHtml === undefined ? {} : contentFields(sanitizeHtml(contentHtml))),
        },
        tagIds,
        relatedPostIds,
        saveRevision: true,
        action: 'blog_posts.updated',
        summary: 'Changed post',
      }));
      await refresh(before, after, context);
      return toAdminBlogPost(after, publicUrls);
    },

    async publish(actor, postId, { updatedAt }, context) {
      const { before, after } = await change(actor, postId, updatedAt, context, (post) => {
        if (post.status === 'PUBLISHED') {
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This post is already published.');
        }
        return {
          change: {
            status: 'PUBLISHED',
            publishedAt: post.publishedAt ?? clock.now(),
            scheduledPublishAt: null,
          },
          saveRevision: false,
          action: 'blog_posts.published',
          summary: 'Published post',
        };
      });
      await refresh(before, after, context);
      return toAdminBlogPost(after, publicUrls);
    },

    async unpublish(actor, postId, { updatedAt }, context) {
      const { before, after } = await change(actor, postId, updatedAt, context, (post) => {
        if (post.status !== 'PUBLISHED' && post.status !== 'SCHEDULED') {
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This post is not published.');
        }
        return {
          change: { status: 'UNPUBLISHED', scheduledPublishAt: null },
          saveRevision: false,
          action: 'blog_posts.unpublished',
          summary: 'Unpublished post',
        };
      });
      await refresh(before, after, context);
      return toAdminBlogPost(after, publicUrls);
    },

    async schedule(actor, postId, { updatedAt, publishAt }, context) {
      const time = new Date(publishAt);
      if (time.getTime() <= clock.now().getTime()) {
        throw new ValidationError('VALIDATION_ERROR', 'Choose a time in the future.', {
          publishAt,
        });
      }
      const { before, after } = await change(actor, postId, updatedAt, context, (post) => {
        if (post.status === 'PUBLISHED') {
          throw new ConflictError(
            'INVALID_STATE_TRANSITION',
            'This post is already published. Unpublish it first to schedule it.',
          );
        }
        return {
          change: { status: 'SCHEDULED', scheduledPublishAt: time },
          saveRevision: false,
          action: 'blog_posts.scheduled',
          summary: 'Scheduled post',
          details: { publishAt: time.toISOString() },
        };
      });
      // A scheduled post is not public yet: nothing on the website changes until it is published.
      await refresh(before, after, context);
      return toAdminBlogPost(after, publicUrls);
    },

    async publishScheduled(context) {
      const now = clock.now();
      const published: string[] = [];
      // One website refresh for the whole run.
      await cacheInvalidator.combine(async () => {
        for (const postId of await repository.findDueScheduled(database, now, SCHEDULED_BATCH)) {
          if ((await publishIfDue(postId, now, context)) !== null) {
            published.push(postId);
          }
        }
      }, context);
      return { published };
    },

    async listRevisions(postId, query) {
      await loadPost(database, postId);
      return paginate(query, async (window) => {
        const { items, total } = await repository.listRevisions(postId, window);
        return { items: items.map(toBlogPostRevisionSummary), total };
      });
    },

    async getRevision(postId, revisionId) {
      const revision = await repository.findRevision(database, postId, revisionId);
      if (revision === null) {
        throw new NotFoundError('NOT_FOUND', 'This revision does not exist.');
      }
      return toBlogPostRevision(revision);
    },

    async restoreRevision(actor, postId, revisionId, { updatedAt }, context) {
      const revision = await repository.findRevision(database, postId, revisionId);
      if (revision === null) {
        throw new NotFoundError('NOT_FOUND', 'This revision does not exist.');
      }
      const { before, after } = await change(actor, postId, updatedAt, context, () => ({
        change: {
          title: revision.title,
          contentJson: revision.contentJson,
          // Cleaned again: the rules may have tightened since the revision was saved.
          ...contentFields(sanitizeHtml(revision.contentHtml)),
        },
        saveRevision: true,
        action: 'blog_posts.revision_restored',
        summary: `Restored revision ${String(revision.revisionNumber)} of post`,
        details: { restoredRevisionNumber: revision.revisionNumber },
      }));
      await refresh(before, after, context);
      return toAdminBlogPost(after, publicUrls);
    },

    async remove(actor, postId, context) {
      const post = await runInTransaction(database, async (transaction) => {
        const post = await loadPost(transaction, postId);
        await repository.softDelete(transaction, postId, clock.now());
        await record(
          transaction,
          actor,
          {
            action: 'blog_posts.deleted',
            postId,
            summary: `Deleted post ${post.title}`,
            details: { before: auditSnapshot(post) },
          },
          context,
        );
        return post;
      });
      await refresh(post, null, context);
    },

    async restore(actor, postId, context) {
      const { binned, restored } = await runInTransaction(database, async (transaction) => {
        const binned = await repository.findInBin(transaction, postId);
        if (binned === null) {
          await loadPost(transaction, postId);
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This post is not in the bin.');
        }
        if (isReservedBlogPostSlug(binned.slug)) {
          throw new ConflictError('SLUG_TAKEN', RESERVED_ON_RESTORE_MESSAGE);
        }
        if (await repository.isSlugTaken(transaction, binned.slug)) {
          throw new ConflictError('SLUG_TAKEN', SLUG_TAKEN_ON_RESTORE_MESSAGE);
        }
        await withSlugCheck(async () => repository.restore(transaction, postId, clock.now()));
        await releasePath(transaction, publicPaths.blogPost(binned.slug));
        const restored = await loadPost(transaction, postId);
        await record(
          transaction,
          actor,
          {
            action: 'blog_posts.restored',
            postId,
            summary: `Restored post ${restored.title} from the bin`,
            details: { before: auditSnapshot(binned), after: auditSnapshot(restored) },
          },
          context,
        );
        return { binned, restored };
      });
      // The caches the delete refreshed, and `seo`: the restore may have taken back an automatic redirect.
      const tags = tagsForBlogPostChange(cacheFactsOf(binned), null);
      await cacheInvalidator.invalidate([...new Set([...tags, cacheTags.seo()])], context);
      return toAdminBlogPost(restored, publicUrls);
    },

    async issuePreviewToken(actor, postId, context) {
      return runInTransaction(database, async (transaction) => {
        const post = await loadPost(transaction, postId);
        const { token, expiresAt } = previewTokens.issue({
          kind: 'blog-post',
          itemId: postId,
          adminUserId: actor.adminUserId,
        });
        // The token itself is never logged: whoever holds it can read the draft until it expires.
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'blog_posts.preview_issued',
            entityType: 'blog_post',
            entityId: postId,
            summary: `Opened a preview of post ${post.title}`,
            details: { status: post.status, expiresAt: expiresAt.toISOString() },
            context,
          },
          transaction,
        );
        return { token, expiresAt: expiresAt.toISOString() };
      });
    },
  };
}
