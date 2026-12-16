/**
 * Redirects (P4-BE-03, kyp/backend/api-design.md, SEO): the admin list and its manual changes, and the
 * public lookup the website makes for a page it cannot find.
 *
 * Rules:
 * - Paths are stored normalised (`normalizeRedirectPath`), so `/Old/` and `/old` are one path.
 * - Redirects never chain and never loop (`redirects.rules.ts`): a new target that redirects on is replaced
 *   by its final target, redirects to the changed path move to that target, and a way back is refused with
 *   `422 REDIRECT_LOOP`.
 * - A redirect from a page the public can see is refused with `409 REDIRECT_FROM_LIVE_PAGE`: it would hide
 *   the page. A second redirect from the same path is `409 ALREADY_EXISTS`.
 * - An edit sends the `updatedAt` it loaded (`409 STALE_UPDATE`) and makes an automatic redirect manual.
 * - Every change is audit-logged and refreshes the `seo` tag, which holds the cached lookups.
 * - The lookup is cached per path, misses too, so unknown addresses do not reach the database each time.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  type AdminRedirect,
  type CreateRedirectBody,
  type ListRedirectsQuery,
  type RedirectStatusCode,
  type UpdateRedirectBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { sha256Hex } from '../../common/crypto/index.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import {
  isLivePath,
  lockRedirects,
  planStoredRedirect,
  redirectsRepository,
  type RedirectRow,
  type RedirectValues,
} from './redirects.store.js';
import { tagsForRedirectChange } from './seo.cache-tags.js';

/** A cached lookup: the redirect's id is kept to count the hit. */
const CachedRedirectSchema = z
  .object({
    id: z.string(),
    toPath: z.string(),
    statusCode: z.union([z.literal(301), z.literal(302)]),
  })
  .nullable();

export type FoundRedirect = z.infer<typeof CachedRedirectSchema>;

export interface RedirectsService {
  list(query: ListRedirectsQuery): Promise<Page<AdminRedirect>>;
  create(
    actor: AdminSessionContext,
    body: CreateRedirectBody,
    context: RequestContext,
  ): Promise<AdminRedirect>;
  update(
    actor: AdminSessionContext,
    redirectId: string,
    body: UpdateRedirectBody,
    context: RequestContext,
  ): Promise<AdminRedirect>;
  remove(actor: AdminSessionContext, redirectId: string, context: RequestContext): Promise<void>;
  /** Where a normalised path goes, or `null`. */
  resolve(path: string): Promise<FoundRedirect>;
  /** Counts one lookup that found a redirect. Called after the answer is sent. */
  countHit(redirectId: string): Promise<void>;
}

export interface RedirectsServiceDependencies {
  database: DatabaseClient;
  cache: Pick<Cache, 'getOrLoad'>;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock?: { now(): Date };
}

const STALE_MESSAGE = 'Someone else changed this redirect. Reload it and try again.';

export function statusCodeOf(value: number): RedirectStatusCode {
  return value === 302 ? 302 : 301;
}

export function toAdminRedirect(row: RedirectRow): AdminRedirect {
  return {
    id: row.id,
    fromPath: row.fromPath,
    toPath: row.toPath,
    statusCode: statusCodeOf(row.statusCode),
    source: row.isAutomatic ? 'automatic' : 'manual',
    hitCount: Number(row.hitCount),
    lastHitAt: row.lastHitAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function snapshot(row: Pick<RedirectRow, 'fromPath' | 'toPath' | 'statusCode' | 'isAutomatic'>) {
  return {
    fromPath: row.fromPath,
    toPath: row.toPath,
    statusCode: row.statusCode,
    source: row.isAutomatic ? 'automatic' : 'manual',
  };
}

export function createRedirectsService({
  database,
  cache,
  audit,
  cacheInvalidator,
  clock = { now: () => new Date() },
}: RedirectsServiceDependencies): RedirectsService {
  const repository = redirectsRepository;

  async function loadRedirect(client: DatabaseClient | Transaction, id: string) {
    const row = await repository.findById(client, id);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', 'Redirect not found.');
    }
    return row;
  }

  /**
   * The checks every manual save shares, under the redirects lock: the source is not a live page and has no
   * other redirect, and the redirect neither chains nor loops. Returns the values to store, with the final
   * target, after moving the redirects that pointed at the source.
   */
  async function prepareSave(
    transaction: Transaction,
    values: RedirectValues,
    editedId: string | null,
  ): Promise<RedirectValues> {
    await lockRedirects(transaction);
    if (await isLivePath(transaction, values.fromPath)) {
      throw new ConflictError(
        'REDIRECT_FROM_LIVE_PAGE',
        'A page the public can see has this address. A redirect would hide it.',
      );
    }
    const existing = await repository.findByFromPath(transaction, values.fromPath);
    if (existing !== null && existing.id !== editedId) {
      throw new ConflictError('ALREADY_EXISTS', 'Another redirect already starts at this address.');
    }
    const plan = await planStoredRedirect(transaction, values.fromPath, values.toPath, editedId);
    if (!plan.ok) {
      throw new BusinessRuleError(
        'REDIRECT_LOOP',
        'This redirect would lead back to its own address.',
      );
    }
    await repository.repoint(transaction, plan.repoint, plan.toPath);
    return { ...values, toPath: plan.toPath };
  }

  async function refresh(context: RequestContext): Promise<void> {
    await cacheInvalidator.invalidate(tagsForRedirectChange(), context);
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.findPage(database, query, window);
        return { items: items.map(toAdminRedirect), total };
      });
    },

    async create(actor, body, context) {
      const created = await runInTransaction(database, async (transaction) => {
        const values = await prepareSave(transaction, body, null);
        const row = await repository.create(transaction, values);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'redirects.created',
            entityType: 'url_redirect',
            entityId: row.id,
            summary: `Added a redirect from ${row.fromPath}`,
            details: { after: snapshot(row) },
            context,
          },
          transaction,
        );
        return row;
      });
      await refresh(context);
      return toAdminRedirect(created);
    },

    async update(actor, redirectId, { updatedAt, ...change }, context) {
      const saved = await runInTransaction(database, async (transaction) => {
        const before = await loadRedirect(transaction, redirectId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const values = await prepareSave(transaction, change, redirectId);
        const after = await repository.update(transaction, redirectId, before.updatedAt, values);
        if (after === null) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'redirects.updated',
            entityType: 'url_redirect',
            entityId: redirectId,
            summary: `Changed the redirect from ${after.fromPath}`,
            details: { before: snapshot(before), after: snapshot(after) },
            context,
          },
          transaction,
        );
        return after;
      });
      await refresh(context);
      return toAdminRedirect(saved);
    },

    async remove(actor, redirectId, context) {
      await runInTransaction(database, async (transaction) => {
        await lockRedirects(transaction);
        const removed = await repository.remove(transaction, redirectId);
        if (removed === null) {
          throw new NotFoundError('NOT_FOUND', 'Redirect not found.');
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'redirects.deleted',
            entityType: 'url_redirect',
            entityId: redirectId,
            summary: `Deleted the redirect from ${removed.fromPath}`,
            details: { before: snapshot(removed) },
            context,
          },
          transaction,
        );
      });
      await refresh(context);
    },

    async resolve(path) {
      const { name, group, ttlSeconds } = CACHED_READS.redirects;
      return cache.getOrLoad(
        `${name}:${sha256Hex(path)}`,
        { ttlSeconds, group, schema: CachedRedirectSchema },
        async () => {
          const row = await repository.findTarget(database, path);
          return row === null
            ? null
            : { id: row.id, toPath: row.toPath, statusCode: statusCodeOf(row.statusCode) };
        },
      );
    },

    async countHit(redirectId) {
      await repository.countHit(database, redirectId, clock.now());
    },
  };
}
