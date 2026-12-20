/**
 * CMS pages for admins: list, read, create, edit, publish, unpublish, revisions, delete (P4-BE-06;
 * kyp/backend/api-design.md, pages).
 *
 * Rules:
 * - A page lives at `/{slug}`, so its slug may not be one of the website's own paths (`RESERVED_SLUGS`).
 * - A new page is a draft. Publish and unpublish are actions of their own; an edit never changes the status.
 *   The first publication sets `publishedAt`; unpublishing keeps it.
 * - The content is sanitised on save. Every save of a page (create, edit, restore) keeps a revision with its
 *   title and content; restoring an older revision saves it again as the newest one.
 * - A page still marked for legal review (a seeded policy text) is published or scheduled only with
 *   `confirmLegalReviewPending: true`.
 * - Scheduling (P4-BE-09) sets a future time on a page that is not published; the worker's minute job
 *   publishes it through `publishScheduled`, which checks again that the page is still scheduled and due, so
 *   a page unpublished or published by hand meanwhile is left alone, and a second run publishes nothing.
 * - Every change checks the `updatedAt` the form loaded and is audit-logged in its own transaction.
 * - Delete moves the page to the bin (a soft delete), so the slug becomes free again; the database takes it out
 *   of the menus and keeps its revisions and SEO fields (BE-0043). A restore (P8-BE-15) brings it back as a
 *   draft with no schedule, as it was off the website while in the bin; a slug a live page uses now, or one
 *   the website took for itself, is refused with `409 SLUG_TAKEN` and nothing changes.
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import { createSlug } from '@zappyo/utilities';
import {
  cacheTags,
  isReservedSlug,
  PAGE_SORT_FIELDS,
  parseSort,
  publicPaths,
  type AdminPage,
  type AdminPageSummary,
  type ContentPreviewToken,
  type CreatePageBody,
  type ListPageRevisionsQuery,
  type ListPagesQuery,
  type PageActionBody,
  type PageRevision,
  type PageRevisionSummary,
  type PublishPageBody,
  type ScheduledContentPublishResult,
  type SchedulePageBody,
  type UpdatePageBody,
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
import { tagsForPageChange } from './pages.cache-tags.js';
import {
  auditSnapshot,
  toAdminPage,
  toAdminPageSummary,
  toPageRevision,
  toPageRevisionSummary,
} from './pages.mapper.js';
import type { Database, PageChange, PageRow, PagesRepository } from './pages.repository.js';

export interface PagesService {
  list(query: ListPagesQuery): Promise<Page<AdminPageSummary>>;
  get(pageId: string): Promise<AdminPage>;
  create(
    actor: AdminSessionContext,
    body: CreatePageBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  update(
    actor: AdminSessionContext,
    pageId: string,
    body: UpdatePageBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  publish(
    actor: AdminSessionContext,
    pageId: string,
    body: PublishPageBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  unpublish(
    actor: AdminSessionContext,
    pageId: string,
    body: PageActionBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  /** Publish at a set time (P4-BE-09). */
  schedule(
    actor: AdminSessionContext,
    pageId: string,
    body: SchedulePageBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  /** Publishes the scheduled pages whose time has come; run every minute by the worker. */
  publishScheduled(context: RequestContext): Promise<ScheduledContentPublishResult>;
  listRevisions(pageId: string, query: ListPageRevisionsQuery): Promise<Page<PageRevisionSummary>>;
  getRevision(pageId: string, revisionId: string): Promise<PageRevision>;
  restoreRevision(
    actor: AdminSessionContext,
    pageId: string,
    revisionId: string,
    body: PageActionBody,
    context: RequestContext,
  ): Promise<AdminPage>;
  remove(actor: AdminSessionContext, pageId: string, context: RequestContext): Promise<void>;
  /** Takes a page out of the bin as a draft (P8-BE-15). */
  restore(actor: AdminSessionContext, pageId: string, context: RequestContext): Promise<AdminPage>;
  /** A short-lived token that lets the website show this page as it is now (P4-BE-07). */
  issuePreviewToken(
    actor: AdminSessionContext,
    pageId: string,
    context: RequestContext,
  ): Promise<ContentPreviewToken>;
}

export interface PagesServiceDependencies {
  database: DatabaseClient;
  repository: PagesRepository;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate' | 'combine'>;
  previewTokens: Pick<ContentPreviewTokens, 'issue'>;
}

const NOT_FOUND_MESSAGE = 'This page does not exist.';
const SLUG_TAKEN_ON_RESTORE_MESSAGE =
  'Another page now uses this slug. Change that page’s slug first, then restore this one.';
const RESERVED_ON_RESTORE_MESSAGE =
  'The website now uses this address itself, so the page cannot come back with this slug.';
const STALE_MESSAGE = 'Someone else changed this page. Reload and try again.';
const LEGAL_REVIEW_MESSAGE =
  'This page is a starter text that still needs a legal review. Confirm to publish it anyway.';
/** Scheduled pages published per run; the rest wait for the next minute. */
const SCHEDULED_BATCH = 50;

export function createPagesService({
  database,
  repository,
  sanitizeHtml,
  audit,
  clock,
  cacheInvalidator,
  previewTokens,
}: PagesServiceDependencies): PagesService {
  /** Call after the commit: the website's page and menus follow at once. */
  async function refresh(
    before: PageRow | null,
    after: PageRow | null,
    context: RequestContext,
  ): Promise<void> {
    await cacheInvalidator.invalidate(tagsForPageChange(before, after), context);
  }

  async function loadPage(client: Database, pageId: string): Promise<PageRow> {
    const row = await repository.findById(client, pageId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  /** Loads the page and refuses an edit made on an older copy. */
  async function loadForChange(
    client: Database,
    pageId: string,
    loadedUpdatedAt: string,
  ): Promise<PageRow> {
    const row = await loadPage(client, pageId);
    if (loadedUpdatedAt !== row.updatedAt.toISOString()) {
      throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
    }
    return row;
  }

  /** Runs a write; a unique-slug violation becomes `409 SLUG_TAKEN`. */
  async function withSlugCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('SLUG_TAKEN', 'Another page already uses this slug.');
      }
      throw error;
    }
  }

  /**
   * Saves a change made on the copy the form loaded, keeps a revision when the content may have changed,
   * moves the page's address when its slug changed, and audit-logs it. Returns the page before and after.
   */
  async function change(
    actor: AdminSessionContext,
    pageId: string,
    loadedUpdatedAt: string,
    context: RequestContext,
    plan: (before: PageRow) => {
      change: PageChange;
      saveRevision: boolean;
      action:
        | 'pages.updated'
        | 'pages.published'
        | 'pages.unpublished'
        | 'pages.scheduled'
        | 'pages.revision_restored';
      summary: string;
      details?: Record<string, unknown>;
    },
  ): Promise<{ before: PageRow; after: PageRow }> {
    return runInTransaction(database, async (transaction) => {
      const before = await loadForChange(transaction, pageId, loadedUpdatedAt);
      const { change, saveRevision, action, summary, details } = plan(before);
      const saved = await withSlugCheck(async () =>
        repository.update(transaction, pageId, change, before.updatedAt, clock.now()),
      );
      if (!saved) {
        throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
      }
      if (saveRevision) {
        const written = await loadPage(transaction, pageId);
        await repository.addRevision(transaction, pageId, written, actor.adminUserId);
      }
      const after = await loadPage(transaction, pageId);
      // A published page leaves a 301 from its old address (P4-BE-03).
      await changePublicPath(transaction, {
        oldPath: publicPaths.cmsPage(before.slug),
        newPath: publicPaths.cmsPage(after.slug),
        wasPublic: before.status === 'PUBLISHED',
      });
      await audit.record(
        {
          adminUserId: actor.adminUserId,
          action,
          entityType: 'content_page',
          entityId: pageId,
          summary: `${summary} ${after.title}`,
          details: { ...details, before: auditSnapshot(before), after: auditSnapshot(after) },
          context,
        },
        transaction,
      );
      return { before, after };
    });
  }

  /**
   * Publishes one scheduled page if it is still scheduled and due, with the same change, revision rule,
   * audit entry and refresh as the publish button (no admin: the schedule did it). `null` when there is
   * nothing to do, or another change got there first.
   */
  async function publishIfDue(
    pageId: string,
    now: Date,
    context: RequestContext,
  ): Promise<PageRow | null> {
    const outcome = await runInTransaction(database, async (transaction) => {
      const before = await repository.findById(transaction, pageId);
      if (
        before?.status !== 'SCHEDULED' ||
        before.scheduledPublishAt === null ||
        before.scheduledPublishAt > now
      ) {
        return null;
      }
      const saved = await repository.update(
        transaction,
        pageId,
        { status: 'PUBLISHED', publishedAt: before.publishedAt ?? now, scheduledPublishAt: null },
        before.updatedAt,
        now,
      );
      if (!saved) {
        return null;
      }
      const after = await loadPage(transaction, pageId);
      await audit.record(
        {
          adminUserId: null,
          action: 'pages.published',
          entityType: 'content_page',
          entityId: pageId,
          summary: `Published page ${after.title} as scheduled`,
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
            deleted: query.deleted,
            sort: parseSort(query.sort, PAGE_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map(toAdminPageSummary), total };
      });
    },

    async get(pageId) {
      return toAdminPage(await loadPage(database, pageId));
    },

    async create(actor, body, context) {
      const slug = body.slug ?? createSlug(body.title);
      if (slug === '') {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The title gives no slug. Type a slug with letters or digits.',
        );
      }
      if (isReservedSlug(slug)) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'The website uses this address itself. Choose another slug.',
        );
      }
      const created = await runInTransaction(database, async (transaction) => {
        await releasePath(transaction, publicPaths.cmsPage(slug));
        const fields = {
          slug,
          title: body.title,
          contentJson: body.contentJson,
          contentHtml: sanitizeHtml(body.contentHtml),
          showInHeader: body.showInHeader,
          showInFooter: body.showInFooter,
          isIndexable: body.isIndexable,
        };
        const { id } = await withSlugCheck(async () => repository.create(transaction, fields));
        await repository.addRevision(transaction, id, fields, actor.adminUserId);
        const created = await loadPage(transaction, id);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'pages.created',
            entityType: 'content_page',
            entityId: id,
            summary: `Created page ${created.title}`,
            details: { after: auditSnapshot(created) },
            context,
          },
          transaction,
        );
        return created;
      });
      await refresh(null, created, context);
      return toAdminPage(created);
    },

    async update(actor, pageId, { updatedAt, contentHtml, ...fields }, context) {
      const { before, after } = await change(actor, pageId, updatedAt, context, () => ({
        change: {
          ...fields,
          ...(contentHtml === undefined ? {} : { contentHtml: sanitizeHtml(contentHtml) }),
        },
        saveRevision: true,
        action: 'pages.updated',
        summary: 'Changed page',
      }));
      await refresh(before, after, context);
      return toAdminPage(after);
    },

    async publish(actor, pageId, { updatedAt, confirmLegalReviewPending }, context) {
      const { before, after } = await change(actor, pageId, updatedAt, context, (page) => {
        if (page.status === 'PUBLISHED') {
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This page is already published.');
        }
        if (page.needsLegalReview && !confirmLegalReviewPending) {
          throw new ConflictError('LEGAL_REVIEW_PENDING', LEGAL_REVIEW_MESSAGE);
        }
        return {
          change: {
            status: 'PUBLISHED',
            publishedAt: page.publishedAt ?? clock.now(),
            scheduledPublishAt: null,
          },
          saveRevision: false,
          action: 'pages.published',
          summary: 'Published page',
          details: { confirmedLegalReviewPending: page.needsLegalReview },
        };
      });
      await refresh(before, after, context);
      return toAdminPage(after);
    },

    async unpublish(actor, pageId, { updatedAt }, context) {
      const { before, after } = await change(actor, pageId, updatedAt, context, (page) => {
        if (page.status !== 'PUBLISHED' && page.status !== 'SCHEDULED') {
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This page is not published.');
        }
        return {
          change: { status: 'UNPUBLISHED', scheduledPublishAt: null },
          saveRevision: false,
          action: 'pages.unpublished',
          summary: 'Unpublished page',
        };
      });
      await refresh(before, after, context);
      return toAdminPage(after);
    },

    async schedule(actor, pageId, { updatedAt, publishAt, confirmLegalReviewPending }, context) {
      const time = new Date(publishAt);
      if (time.getTime() <= clock.now().getTime()) {
        throw new ValidationError('VALIDATION_ERROR', 'Choose a time in the future.', {
          publishAt,
        });
      }
      const { before, after } = await change(actor, pageId, updatedAt, context, (page) => {
        if (page.status === 'PUBLISHED') {
          throw new ConflictError(
            'INVALID_STATE_TRANSITION',
            'This page is already published. Unpublish it first to schedule it.',
          );
        }
        if (page.needsLegalReview && !confirmLegalReviewPending) {
          throw new ConflictError('LEGAL_REVIEW_PENDING', LEGAL_REVIEW_MESSAGE);
        }
        return {
          change: { status: 'SCHEDULED', scheduledPublishAt: time },
          saveRevision: false,
          action: 'pages.scheduled',
          summary: 'Scheduled page',
          details: {
            publishAt: time.toISOString(),
            confirmedLegalReviewPending: page.needsLegalReview,
          },
        };
      });
      // A scheduled page is not public yet: nothing on the website changes until it is published.
      await refresh(before, after, context);
      return toAdminPage(after);
    },

    async publishScheduled(context) {
      const now = clock.now();
      const published: string[] = [];
      // One website refresh for the whole run.
      await cacheInvalidator.combine(async () => {
        for (const pageId of await repository.findDueScheduled(database, now, SCHEDULED_BATCH)) {
          if ((await publishIfDue(pageId, now, context)) !== null) {
            published.push(pageId);
          }
        }
      }, context);
      return { published };
    },

    async listRevisions(pageId, query) {
      await loadPage(database, pageId);
      return paginate(query, async (window) => {
        const { items, total } = await repository.listRevisions(pageId, window);
        return { items: items.map(toPageRevisionSummary), total };
      });
    },

    async getRevision(pageId, revisionId) {
      const revision = await repository.findRevision(database, pageId, revisionId);
      if (revision === null) {
        throw new NotFoundError('NOT_FOUND', 'This revision does not exist.');
      }
      return toPageRevision(revision);
    },

    async restoreRevision(actor, pageId, revisionId, { updatedAt }, context) {
      const revision = await repository.findRevision(database, pageId, revisionId);
      if (revision === null) {
        throw new NotFoundError('NOT_FOUND', 'This revision does not exist.');
      }
      const { before, after } = await change(actor, pageId, updatedAt, context, () => ({
        change: {
          title: revision.title,
          contentJson: revision.contentJson,
          // Cleaned again: the rules may have tightened since the revision was saved.
          contentHtml: sanitizeHtml(revision.contentHtml),
        },
        saveRevision: true,
        action: 'pages.revision_restored',
        summary: `Restored revision ${revision.revisionNumber} of page`,
        details: { restoredRevisionNumber: revision.revisionNumber },
      }));
      await refresh(before, after, context);
      return toAdminPage(after);
    },

    async remove(actor, pageId, context) {
      const page = await runInTransaction(database, async (transaction) => {
        const page = await loadPage(transaction, pageId);
        await repository.softDelete(transaction, pageId, clock.now());
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'pages.deleted',
            entityType: 'content_page',
            entityId: pageId,
            summary: `Deleted page ${page.title}`,
            details: { before: auditSnapshot(page) },
            context,
          },
          transaction,
        );
        return page;
      });
      await refresh(page, null, context);
    },

    async restore(actor, pageId, context) {
      const { binned, restored } = await runInTransaction(database, async (transaction) => {
        const binned = await repository.findInBin(transaction, pageId);
        if (binned === null) {
          await loadPage(transaction, pageId);
          throw new ConflictError('INVALID_STATE_TRANSITION', 'This page is not in the bin.');
        }
        if (isReservedSlug(binned.slug)) {
          throw new ConflictError('SLUG_TAKEN', RESERVED_ON_RESTORE_MESSAGE);
        }
        if (await repository.isSlugTaken(transaction, binned.slug)) {
          throw new ConflictError('SLUG_TAKEN', SLUG_TAKEN_ON_RESTORE_MESSAGE);
        }
        await withSlugCheck(async () => repository.restore(transaction, pageId, clock.now()));
        await releasePath(transaction, publicPaths.cmsPage(binned.slug));
        const restored = await loadPage(transaction, pageId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'pages.restored',
            entityType: 'content_page',
            entityId: pageId,
            summary: `Restored page ${restored.title} from the bin`,
            details: { before: auditSnapshot(binned), after: auditSnapshot(restored) },
            context,
          },
          transaction,
        );
        return { binned, restored };
      });
      // The caches the delete refreshed, and `seo`: the restore may have taken back an automatic redirect.
      await cacheInvalidator.invalidate(
        [...new Set([...tagsForPageChange(binned, null), cacheTags.seo()])],
        context,
      );
      return toAdminPage(restored);
    },

    async issuePreviewToken(actor, pageId, context) {
      return runInTransaction(database, async (transaction) => {
        const page = await loadPage(transaction, pageId);
        const { token, expiresAt } = previewTokens.issue({
          kind: 'page',
          itemId: pageId,
          adminUserId: actor.adminUserId,
        });
        // The token itself is never logged: whoever holds it can read the draft until it expires.
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'pages.preview_issued',
            entityType: 'content_page',
            entityId: pageId,
            summary: `Opened a preview of page ${page.title}`,
            details: { status: page.status, expiresAt: expiresAt.toISOString() },
            context,
          },
          transaction,
        );
        return { token, expiresAt: expiresAt.toISOString() };
      });
    },
  };
}
