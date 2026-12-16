/**
 * The media library (kyp/backend/api-design.md, media): list, read with usage, edit alt text and title,
 * delete. Files arrive through upload sessions with purpose `MEDIA` (the uploads module) and are turned
 * into variants by the worker's `process-image` job.
 *
 * Rules:
 * - Listing is also open to `games.edit`, `categories.manage` and `collections.manage`: the media picker inside those forms needs
 *   only the form's permission (kyp/adminpanel/roles-and-permissions.md). Everything else needs
 *   `media.manage`.
 * - An asset that a game, category, collection or ad campaign uses cannot be deleted (`422 MEDIA_IN_USE`,
 *   with where it is used).
 * - Delete hides the asset at once and queues `delete-media-files`, which removes its files and its row.
 *   If the queue cannot be reached the asset stays hidden and the error is logged.
 * - Every change is audit-logged in its own transaction.
 * - A new alt text refreshes the public pages that show it after the commit (`media.cache-tags.ts`):
 *   the public games that show the file as a screenshot and the published posts it is the featured image of.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  DELETE_MEDIA_FILES,
  MEDIA_SORT_FIELDS,
  parseSort,
  type AdminMediaAsset,
  type AdminMediaAssetDetail,
  type ListMediaQuery,
  type UpdateMediaAssetBody,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { tagsForMediaAltTextChange } from './media.cache-tags.js';
import { toAdminMediaAsset } from './media.mapper.js';
import type { Database, MediaAssetRow, MediaRepository } from './media.repository.js';

export interface MediaService {
  list(actor: AdminSessionContext, query: ListMediaQuery): Promise<Page<AdminMediaAsset>>;
  get(mediaAssetId: string): Promise<AdminMediaAssetDetail>;
  update(
    actor: AdminSessionContext,
    mediaAssetId: string,
    body: UpdateMediaAssetBody,
    context: RequestContext,
  ): Promise<AdminMediaAssetDetail>;
  remove(actor: AdminSessionContext, mediaAssetId: string, context: RequestContext): Promise<void>;
}

export interface MediaServiceDependencies {
  database: DatabaseClient;
  repository: MediaRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  jobs: JobProducer;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock: Clock;
  logger: Logger;
}

/** The permissions that may list the library: its own, and the forms that hold a media picker. */
export const MEDIA_LIST_PERMISSIONS = [
  'media.manage',
  'games.edit',
  'categories.manage',
  'collections.manage',
  // The SEO form's sharing image (decision 0025).
  'seo.manage',
  // The CMS page editor's images (P4-BE-06).
  'pages.manage',
  // The blog editor's featured images, avatars and inline images (P4-BE-08).
  'blog.manage',
  // Images in FAQ answers (P4-BE-10).
  'faqs.manage',
] as const;

const STALE_MESSAGE = 'Someone else changed this file. Reload and try again.';

export function createMediaService({
  database,
  repository,
  publicUrls,
  jobs,
  audit,
  cacheInvalidator,
  clock,
  logger,
}: MediaServiceDependencies): MediaService {
  async function loadAsset(client: Database, mediaAssetId: string): Promise<MediaAssetRow> {
    const asset = await repository.findById(client, mediaAssetId);
    if (asset === null) {
      throw new NotFoundError('NOT_FOUND', 'This file does not exist.');
    }
    return asset;
  }

  async function detailOf(client: Database, asset: MediaAssetRow): Promise<AdminMediaAssetDetail> {
    return {
      ...toAdminMediaAsset(asset, publicUrls),
      usage: await repository.usageOf(client, asset.id),
    };
  }

  return {
    async list(actor, query) {
      if (!MEDIA_LIST_PERMISSIONS.some((permission) => actor.permissions.includes(permission))) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            kind: query.kind,
            status: query.status,
            q: query.q,
            sort: parseSort(query.sort, MEDIA_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map((item) => toAdminMediaAsset(item, publicUrls)), total };
      });
    },

    async get(mediaAssetId) {
      return detailOf(database, await loadAsset(database, mediaAssetId));
    },

    async update(actor, mediaAssetId, { updatedAt, altText, title }, context) {
      const { detail, tags } = await runInTransaction(database, async (transaction) => {
        const before = await loadAsset(transaction, mediaAssetId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const saved = await repository.update(
          transaction,
          mediaAssetId,
          { altText, title },
          before.updatedAt,
          clock.now(),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadAsset(transaction, mediaAssetId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'media.updated',
            entityType: 'media_asset',
            entityId: mediaAssetId,
            summary: 'Changed a media file',
            details: {
              before: { altText: before.altText, title: before.title },
              after: { altText: after.altText, title: after.title },
            },
            context,
          },
          transaction,
        );
        return {
          detail: await detailOf(transaction, after),
          tags:
            after.altText === before.altText
              ? []
              : tagsForMediaAltTextChange(
                  await repository.publicPlacesOf(transaction, mediaAssetId),
                ),
        };
      });
      await cacheInvalidator.invalidate(tags, context);
      return detail;
    },

    async remove(actor, mediaAssetId, context) {
      await runInTransaction(database, async (transaction) => {
        const asset = await loadAsset(transaction, mediaAssetId);
        const usage = await repository.usageOf(transaction, mediaAssetId);
        if (usage.length > 0) {
          throw new BusinessRuleError(
            'MEDIA_IN_USE',
            'This file is in use. Remove it from the games and categories that use it first.',
            { usage },
          );
        }
        await repository.softDelete(transaction, mediaAssetId, clock.now());
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'media.deleted',
            entityType: 'media_asset',
            entityId: mediaAssetId,
            summary: 'Deleted a media file',
            details: { before: { originalFileName: asset.originalFileName, title: asset.title } },
            context,
          },
          transaction,
        );
      });
      try {
        await jobs.enqueue(DELETE_MEDIA_FILES, { mediaAssetId }, { requestId: context.requestId });
      } catch (error) {
        logger.error({ err: error, mediaAssetId }, 'delete-media-files could not be queued');
      }
    },
  };
}
