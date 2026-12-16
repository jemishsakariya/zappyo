/**
 * Database access for SEO overrides (`seo_metadata`) and the item facts the SEO form shows. Every function
 * takes the client to run on, so the service decides what shares a transaction.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { SeoEntityType, StructuredDataSettings } from '@zappyo/validation';

type Database = DatabaseClient | Transaction;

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

const OVERRIDE_SELECT = {
  id: true,
  entityType: true,
  entityId: true,
  routeKey: true,
  metaTitle: true,
  metaDescription: true,
  canonicalPath: true,
  ogTitle: true,
  ogDescription: true,
  ogImageMediaId: true,
  structuredDataSettings: true,
  updatedAt: true,
  ogImageMedia: { select: MEDIA_SELECT },
} as const;

async function findOverrideRow(client: Database, where: object) {
  return client.seoMetadata.findFirst({ where, select: OVERRIDE_SELECT });
}

async function findImageRow(client: Database, mediaAssetId: string) {
  return client.mediaAsset.findFirst({
    where: { id: mediaAssetId, deletedAt: null, kind: 'IMAGE' },
    select: MEDIA_SELECT,
  });
}

export type SeoOverrideRow = NonNullable<Awaited<ReturnType<typeof findOverrideRow>>>;
export type SeoMediaRow = NonNullable<Awaited<ReturnType<typeof findImageRow>>>;

/** One override row is named by an item id or, for fixed pages, a route key. */
export type SeoOwner =
  | { entityType: Exclude<SeoEntityType, 'STATIC_ROUTE'>; entityId: string }
  | { entityType: 'STATIC_ROUTE'; routeKey: string };

export interface SeoOverrideValues {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalPath: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImageMediaId: string | null;
  structuredDataSettings: StructuredDataSettings;
}

function ownerColumns(owner: SeoOwner) {
  return owner.entityType === 'STATIC_ROUTE'
    ? { entityType: owner.entityType, routeKey: owner.routeKey }
    : { entityType: owner.entityType, entityId: owner.entityId };
}

export interface SeoRepository {
  findOverride(client: Database, owner: SeoOwner): Promise<SeoOverrideRow | null>;
  /** The overrides of every fixed page that has one. */
  findStaticRouteOverrides(client: Database): Promise<SeoOverrideRow[]>;
  createOverride(
    client: Database,
    owner: SeoOwner,
    values: SeoOverrideValues,
  ): Promise<SeoOverrideRow>;
  /** Saves only when the row still has `loadedUpdatedAt`; `null` when someone saved in between. */
  updateOverride(
    client: Database,
    id: string,
    loadedUpdatedAt: Date,
    values: SeoOverrideValues,
  ): Promise<SeoOverrideRow | null>;
  /** A media asset that may be used as an image: not deleted. */
  findImage(client: Database, mediaAssetId: string): Promise<SeoMediaRow | null>;
  /** The image a stored media key belongs to (`media/…/{assetId}/w1200.webp` lives under its prefix). */
  findImageByKey(client: Database, key: string): Promise<SeoMediaRow | null>;
}

export function createSeoRepository(): SeoRepository {
  return {
    async findOverride(client, owner) {
      return findOverrideRow(client, ownerColumns(owner));
    },

    async findStaticRouteOverrides(client) {
      return client.seoMetadata.findMany({
        where: { entityType: 'STATIC_ROUTE' },
        select: OVERRIDE_SELECT,
      });
    },

    async createOverride(client, owner, values) {
      return client.seoMetadata.create({
        data: { ...ownerColumns(owner), ...values },
        select: OVERRIDE_SELECT,
      });
    },

    async updateOverride(client, id, loadedUpdatedAt, values) {
      const { count } = await client.seoMetadata.updateMany({
        where: { id, updatedAt: loadedUpdatedAt },
        data: values,
      });
      return count === 0
        ? null
        : client.seoMetadata.findUniqueOrThrow({ where: { id }, select: OVERRIDE_SELECT });
    },

    async findImage(client, mediaAssetId) {
      return findImageRow(client, mediaAssetId);
    },

    async findImageByKey(client, key) {
      const storagePrefix = key.slice(0, key.lastIndexOf('/') + 1);
      return client.mediaAsset.findFirst({
        where: { storagePrefix, deletedAt: null, kind: 'IMAGE' },
        select: MEDIA_SELECT,
      });
    },
  };
}
