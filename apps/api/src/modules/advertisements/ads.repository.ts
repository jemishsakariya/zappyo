/**
 * Database access for the advertising tables (kyp/backend/database-design.md section 9). Every function
 * takes the client to run on, so the services decide what shares a transaction.
 */
import { sql, type DatabaseClient, type Transaction } from '@zappyo/database';
import type {
  AdCampaignStatus,
  AdConnectionStatus,
  AdDevice,
  AdFormat,
  AdPageType,
  AdProviderKey,
  AdReportBreakdown,
  AdReportQuery,
} from '@zappyo/validation';
import { z } from 'zod';

import type { JsonObject } from '../../common/audit/index.js';

export type Database = DatabaseClient | Transaction;

const MEDIA_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
  deletedAt: true,
} as const;

const PROVIDER_SELECT = {
  id: true,
  key: true,
  isEnabled: true,
  publicConfig: true,
  secretConfigEncrypted: true,
  connectionStatus: true,
  connectionMessage: true,
  lastCheckedAt: true,
  updatedAt: true,
} as const;

const CAMPAIGN_SELECT = {
  id: true,
  kind: true,
  name: true,
  imageMediaId: true,
  targetUrl: true,
  altText: true,
  startsAt: true,
  endsAt: true,
  priority: true,
  isEnabled: true,
  createdAt: true,
  updatedAt: true,
  image: { select: MEDIA_SELECT },
  placements: {
    select: { placement: { select: { id: true, key: true, name: true } } },
    orderBy: { placement: { sortOrder: 'asc' } },
  },
} as const;

const PLACEMENT_SELECT = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  pageTypes: true,
  devices: true,
  desktopWidth: true,
  desktopHeight: true,
  phoneWidth: true,
  phoneHeight: true,
  filledBy: true,
  isEnabled: true,
  sortOrder: true,
  updatedAt: true,
  unit: {
    select: {
      id: true,
      name: true,
      providerUnitId: true,
      isEnabled: true,
      provider: { select: { key: true } },
    },
  },
  campaigns: {
    select: {
      campaign: {
        select: {
          id: true,
          kind: true,
          isEnabled: true,
          startsAt: true,
          endsAt: true,
          priority: true,
          altText: true,
          targetUrl: true,
          image: { select: MEDIA_SELECT },
        },
      },
    },
  },
} as const;

const UNIT_SELECT = {
  id: true,
  format: true,
  name: true,
  providerUnitId: true,
  isEnabled: true,
  createdAt: true,
  updatedAt: true,
  provider: { select: { id: true, key: true } },
  placement: { select: { id: true, key: true, name: true } },
} as const;

async function findProviderRow(client: Database, providerId: string) {
  return client.adProvider.findUnique({ where: { id: providerId }, select: PROVIDER_SELECT });
}
async function findPlacementRow(client: Database, placementId: string) {
  return client.adPlacement.findUnique({ where: { id: placementId }, select: PLACEMENT_SELECT });
}
async function findUnitRow(client: Database, unitId: string) {
  return client.adUnit.findUnique({ where: { id: unitId }, select: UNIT_SELECT });
}
async function findCampaignRow(client: Database, campaignId: string) {
  return client.adCampaign.findUnique({ where: { id: campaignId }, select: CAMPAIGN_SELECT });
}
async function findImageRow(client: Database, mediaAssetId: string) {
  return client.mediaAsset.findFirst({
    where: { id: mediaAssetId, deletedAt: null },
    select: MEDIA_SELECT,
  });
}

export type AdProviderRow = NonNullable<Awaited<ReturnType<typeof findProviderRow>>>;
export type AdPlacementRow = NonNullable<Awaited<ReturnType<typeof findPlacementRow>>>;
export type AdUnitRow = NonNullable<Awaited<ReturnType<typeof findUnitRow>>>;
export type AdCampaignRow = NonNullable<Awaited<ReturnType<typeof findCampaignRow>>>;
export type AdMediaRow = NonNullable<Awaited<ReturnType<typeof findImageRow>>>;

export interface ProviderChange {
  isEnabled?: boolean;
  publicConfig?: JsonObject;
  secretConfigEncrypted?: string | null;
  /** Forget the last check: it was about other values. */
  clearCheck?: boolean;
}

export interface PlacementValues {
  name: string;
  description: string;
  pageTypes: AdPageType[];
  devices: AdDevice[];
  desktopWidth: number;
  desktopHeight: number;
  phoneWidth: number;
  phoneHeight: number;
  filledBy: AdProviderKey | null;
  isEnabled: boolean;
  sortOrder: number;
}

export interface UnitValues {
  name: string;
  providerUnitId: string;
  placementId: string | null;
  isEnabled: boolean;
}

export interface CampaignValues {
  kind: 'PROMO' | 'SPONSOR';
  name: string;
  imageMediaId: string;
  targetUrl: string;
  altText: string;
  startsAt: Date;
  endsAt: Date | null;
  priority: number;
  isEnabled: boolean;
}

/** The Prisma filter of campaigns with a status at `now` (`campaignStatusAt`). */
function campaignStatusWhere(status: AdCampaignStatus, now: Date) {
  const notEnded = { OR: [{ endsAt: null }, { endsAt: { gt: now } }] };
  switch (status) {
    case 'OFF':
      return { isEnabled: false };
    case 'ENDED':
      return { isEnabled: true, endsAt: { lte: now } };
    case 'SCHEDULED':
      return { isEnabled: true, startsAt: { gt: now }, ...notEnded };
    case 'RUNNING':
      return { isEnabled: true, startsAt: { lte: now }, ...notEnded };
  }
}

const ReportRowSchema = z.object({
  key: z.string(),
  adRequests: z.bigint(),
  impressions: z.bigint(),
  clicks: z.bigint(),
  earnings: z.bigint(),
});
const ReportFactsSchema = z.object({ provider: z.string(), currency: z.string() });

export type ReportSumRow = z.infer<typeof ReportRowSchema>;

/** The SQL that gives each snapshot its key for a breakdown. Fixed fragments: nothing comes from input. */
const BREAKDOWN_KEYS: { readonly [Breakdown in AdReportBreakdown]: ReturnType<typeof sql> } = {
  date: sql`to_char(report_date, 'YYYY-MM-DD')`,
  placement: sql`placement_key`,
  game: sql`COALESCE(game_id::text, '')`,
  device: sql`device`,
  country: sql`country`,
};

function reportFilterOf(query: AdReportQuery) {
  const none = sql``;
  return sql`
    WHERE report_date BETWEEN ${query.from}::date AND ${query.to}::date
    ${query.provider === undefined ? none : sql`AND provider_key = ${query.provider}::"AdProviderKey"`}
    ${query.placement === undefined ? none : sql`AND placement_key = ${query.placement}`}
    ${query.gameId === undefined ? none : sql`AND game_id = ${query.gameId}::uuid`}
    ${query.device === undefined ? none : sql`AND device = ${query.device}`}
    ${query.country === undefined ? none : sql`AND country = ${query.country}`}`;
}

export interface AdsRepository {
  listProviders(client: Database): Promise<AdProviderRow[]>;
  findProvider(client: Database, providerId: string): Promise<AdProviderRow | null>;
  /** Change the row if it still has the `updatedAt` the caller read; `false` when someone changed it first. */
  updateProvider(
    transaction: Transaction,
    providerId: string,
    change: ProviderChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Store a check's result. The configuration did not change, so `updatedAt` stays as it was. */
  saveProviderCheck(
    transaction: Transaction,
    provider: AdProviderRow,
    check: { status: AdConnectionStatus; message: string; checkedAt: Date },
  ): Promise<AdProviderRow>;

  listPlacements(client: Database): Promise<AdPlacementRow[]>;
  findPlacement(client: Database, placementId: string): Promise<AdPlacementRow | null>;
  /** The sort order after the last placement. */
  nextPlacementSortOrder(client: Database): Promise<number>;
  /** The ids of these placements that exist. */
  existingPlacementIds(client: Database, placementIds: readonly string[]): Promise<string[]>;
  createPlacement(
    transaction: Transaction,
    values: PlacementValues & { key: string },
  ): Promise<string>;
  updatePlacement(
    transaction: Transaction,
    placementId: string,
    values: PlacementValues,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  deletePlacement(transaction: Transaction, placementId: string): Promise<void>;

  listUnits(client: Database): Promise<AdUnitRow[]>;
  findUnit(client: Database, unitId: string): Promise<AdUnitRow | null>;
  /** The unit linked to a placement, if any. */
  unitOfPlacement(client: Database, placementId: string): Promise<{ id: string } | null>;
  providerIdOf(client: Database, provider: AdProviderKey): Promise<string>;
  createUnit(
    transaction: Transaction,
    values: UnitValues & { providerId: string; format: AdFormat },
  ): Promise<string>;
  updateUnit(
    transaction: Transaction,
    unitId: string,
    values: UnitValues,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  deleteUnit(transaction: Transaction, unitId: string): Promise<void>;

  listCampaigns(
    client: Database,
    filter: { status?: AdCampaignStatus | undefined; now: Date },
    order: { field: 'startsAt' | 'priority' | 'name' | 'createdAt'; direction: 'asc' | 'desc' },
    window: { skip: number; take: number },
  ): Promise<{ items: AdCampaignRow[]; total: number }>;
  findCampaign(client: Database, campaignId: string): Promise<AdCampaignRow | null>;
  findImage(client: Database, mediaAssetId: string): Promise<AdMediaRow | null>;
  createCampaign(
    transaction: Transaction,
    values: CampaignValues,
    placementIds: readonly string[],
  ): Promise<string>;
  updateCampaign(
    transaction: Transaction,
    campaignId: string,
    values: CampaignValues,
    placementIds: readonly string[],
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  deleteCampaign(transaction: Transaction, campaignId: string): Promise<void>;
  countCampaigns(client: Database, status: AdCampaignStatus, now: Date): Promise<number>;

  /** True when at least one provider report has been stored, whatever its dates. */
  hasAnySnapshot(client: Database): Promise<boolean>;
  /** The stored report numbers matching the query, summed per breakdown key, in key order. */
  sumSnapshots(client: Database, query: AdReportQuery): Promise<ReportSumRow[]>;
  /** The providers and currencies of the snapshots matching the query. */
  snapshotFacts(
    client: Database,
    query: AdReportQuery,
  ): Promise<Array<{ provider: string; currency: string }>>;
}

export function createAdsRepository(): AdsRepository {
  return {
    async listProviders(client) {
      return client.adProvider.findMany({ select: PROVIDER_SELECT, orderBy: { key: 'asc' } });
    },

    async findProvider(client, providerId) {
      return findProviderRow(client, providerId);
    },

    async updateProvider(transaction, providerId, change, readUpdatedAt, now) {
      const { count } = await transaction.adProvider.updateMany({
        where: { id: providerId, updatedAt: readUpdatedAt },
        data: {
          ...(change.isEnabled === undefined ? {} : { isEnabled: change.isEnabled }),
          ...(change.publicConfig === undefined ? {} : { publicConfig: change.publicConfig }),
          ...(change.secretConfigEncrypted === undefined
            ? {}
            : { secretConfigEncrypted: change.secretConfigEncrypted }),
          ...(change.clearCheck === true
            ? { connectionStatus: 'NOT_CHECKED', connectionMessage: '', lastCheckedAt: null }
            : {}),
          updatedAt: now,
        },
      });
      return count === 1;
    },

    async saveProviderCheck(transaction, provider, check) {
      return transaction.adProvider.update({
        where: { id: provider.id },
        data: {
          connectionStatus: check.status,
          connectionMessage: check.message,
          lastCheckedAt: check.checkedAt,
          updatedAt: provider.updatedAt,
        },
        select: PROVIDER_SELECT,
      });
    },

    async listPlacements(client) {
      return client.adPlacement.findMany({
        select: PLACEMENT_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }],
      });
    },

    async findPlacement(client, placementId) {
      return findPlacementRow(client, placementId);
    },

    async nextPlacementSortOrder(client) {
      const { _max: max } = await client.adPlacement.aggregate({ _max: { sortOrder: true } });
      return (max.sortOrder ?? -1) + 1;
    },

    async existingPlacementIds(client, placementIds) {
      const rows = await client.adPlacement.findMany({
        where: { id: { in: [...placementIds] } },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    },

    async createPlacement(transaction, values) {
      const row = await transaction.adPlacement.create({ data: values, select: { id: true } });
      return row.id;
    },

    async updatePlacement(transaction, placementId, values, readUpdatedAt, now) {
      const { count } = await transaction.adPlacement.updateMany({
        where: { id: placementId, updatedAt: readUpdatedAt },
        data: { ...values, updatedAt: now },
      });
      return count === 1;
    },

    async deletePlacement(transaction, placementId) {
      await transaction.adPlacement.delete({ where: { id: placementId } });
    },

    async listUnits(client) {
      return client.adUnit.findMany({
        select: UNIT_SELECT,
        orderBy: [{ provider: { key: 'asc' } }, { format: 'asc' }, { name: 'asc' }],
      });
    },

    async findUnit(client, unitId) {
      return findUnitRow(client, unitId);
    },

    async unitOfPlacement(client, placementId) {
      return client.adUnit.findUnique({ where: { placementId }, select: { id: true } });
    },

    async providerIdOf(client, provider) {
      const row = await client.adProvider.findUniqueOrThrow({
        where: { key: provider },
        select: { id: true },
      });
      return row.id;
    },

    async createUnit(transaction, values) {
      const row = await transaction.adUnit.create({ data: values, select: { id: true } });
      return row.id;
    },

    async updateUnit(transaction, unitId, values, readUpdatedAt, now) {
      const { count } = await transaction.adUnit.updateMany({
        where: { id: unitId, updatedAt: readUpdatedAt },
        data: { ...values, updatedAt: now },
      });
      return count === 1;
    },

    async deleteUnit(transaction, unitId) {
      await transaction.adUnit.delete({ where: { id: unitId } });
    },

    async listCampaigns(client, { status, now }, order, window) {
      const where = status === undefined ? {} : campaignStatusWhere(status, now);
      const [items, total] = await Promise.all([
        client.adCampaign.findMany({
          where,
          select: CAMPAIGN_SELECT,
          orderBy: [{ [order.field]: order.direction }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        client.adCampaign.count({ where }),
      ]);
      return { items, total };
    },

    async findCampaign(client, campaignId) {
      return findCampaignRow(client, campaignId);
    },

    async findImage(client, mediaAssetId) {
      return findImageRow(client, mediaAssetId);
    },

    async createCampaign(transaction, values, placementIds) {
      const row = await transaction.adCampaign.create({
        data: {
          ...values,
          placements: { create: placementIds.map((placementId) => ({ placementId })) },
        },
        select: { id: true },
      });
      return row.id;
    },

    async updateCampaign(transaction, campaignId, values, placementIds, readUpdatedAt, now) {
      const { count } = await transaction.adCampaign.updateMany({
        where: { id: campaignId, updatedAt: readUpdatedAt },
        data: { ...values, updatedAt: now },
      });
      if (count !== 1) {
        return false;
      }
      await transaction.adCampaignPlacement.deleteMany({ where: { campaignId } });
      await transaction.adCampaignPlacement.createMany({
        data: placementIds.map((placementId) => ({ campaignId, placementId })),
      });
      return true;
    },

    async deleteCampaign(transaction, campaignId) {
      await transaction.adCampaign.delete({ where: { id: campaignId } });
    },

    async countCampaigns(client, status, now) {
      return client.adCampaign.count({ where: campaignStatusWhere(status, now) });
    },

    async hasAnySnapshot(client) {
      return (await client.adReportingSnapshot.findFirst({ select: { id: true } })) !== null;
    },

    async sumSnapshots(client, query) {
      const key = BREAKDOWN_KEYS[query.breakdown];
      const rows = await client.$queryRaw<unknown[]>(sql`
        SELECT ${key} AS key,
          SUM(ad_requests)::bigint AS "adRequests",
          SUM(impressions)::bigint AS impressions,
          SUM(clicks)::bigint AS clicks,
          SUM(estimated_earnings_micros)::bigint AS earnings
        FROM ad_reporting_snapshots
        ${reportFilterOf(query)}
        GROUP BY 1
        ORDER BY 1`);
      return z.array(ReportRowSchema).parse(rows);
    },

    async snapshotFacts(client, query) {
      const rows = await client.$queryRaw<unknown[]>(sql`
        SELECT DISTINCT provider_key::text AS provider, currency
        FROM ad_reporting_snapshots
        ${reportFilterOf(query)}
        ORDER BY 1, 2`);
      return z.array(ReportFactsSchema).parse(rows);
    },
  };
}
