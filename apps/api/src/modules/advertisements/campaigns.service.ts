/**
 * Ad campaigns (P5-BE-05; decision 0027 points 1 and 10): house promotions and direct sponsorships, both
 * served by `internal_promo` in the placements it fills.
 *
 * Rules:
 * - The image is a processed (`READY`) still image of the media library; the media library then refuses to
 *   delete it while the campaign uses it.
 * - The target is an `https://` address or a path on this site, and the end comes after the start (both
 *   checked by the body schema). Every placement must exist.
 * - The status (scheduled, running, ended, off) is calculated from the dates and the switch
 *   (`campaignStatusAt`); the list can be filtered by it.
 * - An edit replaces the whole campaign and sends the `updatedAt` it loaded (`409 STALE_UPDATE`
 *   otherwise). Every change is audited and refreshes the ad configuration (`ads`).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  AD_CAMPAIGN_SORT_FIELDS,
  campaignStatusAt,
  parseSort,
  type AdminAdCampaign,
  type CreateAdCampaignBody,
  type ListAdCampaignsQuery,
  type UpdateAdCampaignBody,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdsChanges } from './ads.changes.js';
import type { AdCampaignRow, AdsRepository, CampaignValues } from './ads.repository.js';

export interface AdCampaignsService {
  list(query: ListAdCampaignsQuery): Promise<Page<AdminAdCampaign>>;
  get(campaignId: string): Promise<AdminAdCampaign>;
  create(
    actor: AdminSessionContext,
    body: CreateAdCampaignBody,
    context: RequestContext,
  ): Promise<AdminAdCampaign>;
  replace(
    actor: AdminSessionContext,
    campaignId: string,
    body: UpdateAdCampaignBody,
    context: RequestContext,
  ): Promise<AdminAdCampaign>;
  remove(actor: AdminSessionContext, campaignId: string, context: RequestContext): Promise<void>;
}

export interface AdCampaignsServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  changes: AdsChanges;
  clock: Clock;
  publicUrls: Pick<PublicUrls, 'media'>;
}

const NOT_FOUND_MESSAGE = 'This campaign does not exist.';

function valuesOf(body: CreateAdCampaignBody): CampaignValues {
  return {
    kind: body.kind,
    name: body.name,
    imageMediaId: body.imageMediaId,
    targetUrl: body.targetUrl,
    altText: body.altText,
    startsAt: new Date(body.startsAt),
    endsAt: body.endsAt === null ? null : new Date(body.endsAt),
    priority: body.priority,
    isEnabled: body.isEnabled,
  };
}

function snapshotOf(row: AdCampaignRow): CampaignValues & { placementIds: string[] } {
  return {
    kind: row.kind,
    name: row.name,
    imageMediaId: row.imageMediaId,
    targetUrl: row.targetUrl,
    altText: row.altText,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    priority: row.priority,
    isEnabled: row.isEnabled,
    placementIds: row.placements.map(({ placement }) => placement.id),
  };
}

export function createAdCampaignsService({
  database,
  repository,
  changes,
  clock,
  publicUrls,
}: AdCampaignsServiceDependencies): AdCampaignsService {
  function present(row: AdCampaignRow, now: Date): AdminAdCampaign {
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      imageMediaId: row.imageMediaId,
      image: row.image.deletedAt === null ? toMediaAssetSummary(row.image, publicUrls) : null,
      targetUrl: row.targetUrl,
      altText: row.altText,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt?.toISOString() ?? null,
      priority: row.priority,
      isEnabled: row.isEnabled,
      status: campaignStatusAt(row, now),
      placements: row.placements.map(({ placement }) => placement),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async function load(
    client: DatabaseClient | Transaction,
    campaignId: string,
  ): Promise<AdCampaignRow> {
    const row = await repository.findCampaign(client, campaignId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  /** Refuses an image that is not a ready still image, and placements that do not exist. */
  async function checkReferences(
    transaction: Transaction,
    body: CreateAdCampaignBody,
  ): Promise<void> {
    const image = await repository.findImage(transaction, body.imageMediaId);
    if (image === null || image.kind !== 'IMAGE' || image.status !== 'READY') {
      throw new ValidationError('VALIDATION_ERROR', 'Choose a processed image.', [
        {
          path: 'imageMediaId',
          message: 'Choose a processed still image from the media library.',
        },
      ]);
    }
    const found = await repository.existingPlacementIds(transaction, body.placementIds);
    if (found.length !== body.placementIds.length) {
      throw new ValidationError('VALIDATION_ERROR', 'A chosen placement does not exist.', [
        { path: 'placementIds', message: 'One of the chosen placements does not exist.' },
      ]);
    }
  }

  return {
    async list({ page, pageSize, status, sort }) {
      const now = clock.now();
      const order = parseSort(sort, AD_CAMPAIGN_SORT_FIELDS);
      return paginate({ page, pageSize }, async (window) => {
        const { items, total } = await repository.listCampaigns(
          database,
          { status, now },
          order,
          window,
        );
        return { items: items.map((row) => present(row, now)), total };
      });
    },

    async get(campaignId) {
      return present(await load(database, campaignId), clock.now());
    },

    async create(actor, body, context) {
      const campaignId = await changes.run('inventory', context, async (transaction) => {
        await checkReferences(transaction, body);
        const values = valuesOf(body);
        const id = await repository.createCampaign(transaction, values, body.placementIds);
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.campaign_created',
            entityType: 'ad_campaign',
            entityId: id,
            summary: `Created the campaign ${body.name}`,
            details: { after: { ...values, placementIds: body.placementIds } },
          },
          context,
        );
        return id;
      });
      return present(await load(database, campaignId), clock.now());
    },

    async replace(actor, campaignId, body, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, campaignId);
        const stale = new ConflictError(
          'STALE_UPDATE',
          'Someone else changed this campaign. Reload and try again.',
        );
        if (row.updatedAt.toISOString() !== body.updatedAt) {
          throw stale;
        }
        await checkReferences(transaction, body);
        const values = valuesOf(body);
        const updated = await repository.updateCampaign(
          transaction,
          row.id,
          values,
          body.placementIds,
          row.updatedAt,
          clock.now(),
        );
        if (!updated) {
          throw stale;
        }
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.campaign_updated',
            entityType: 'ad_campaign',
            entityId: row.id,
            summary: `Changed the campaign ${body.name}`,
            details: {
              before: snapshotOf(row),
              after: { ...values, placementIds: body.placementIds },
            },
          },
          context,
        );
      });
      return present(await load(database, campaignId), clock.now());
    },

    async remove(actor, campaignId, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, campaignId);
        await repository.deleteCampaign(transaction, row.id);
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.campaign_deleted',
            entityType: 'ad_campaign',
            entityId: row.id,
            summary: `Deleted the campaign ${row.name}`,
            details: { before: snapshotOf(row) },
          },
          context,
        );
      });
    },
  };
}
