/** Database queries for the media library. Deleted assets are never returned. */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { MEDIA_SORT_FIELDS, MediaKind, MediaStatus } from '@zappyo/validation';

import { PUBLIC_GAME_WHERE } from '../../common/catalogue/public-games.js';
import type { PageWindow } from '../../common/http/paginate.js';
import type { MediaPublicPlaces } from './media.cache-tags.js';

export type Database = DatabaseClient | Transaction;

export interface MediaAssetRow {
  id: string;
  kind: MediaKind;
  status: MediaStatus;
  storagePrefix: string;
  originalFileName: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: bigint;
  variants: unknown;
  altText: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaUsageRow {
  type: 'GAME' | 'CATEGORY' | 'COLLECTION' | 'AD_CAMPAIGN';
  id: string;
  title: string;
  role: string;
}

export interface MediaListFilter {
  kind?: MediaKind | undefined;
  status?: MediaStatus | undefined;
  q?: string | undefined;
  sort: { field: (typeof MEDIA_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface MediaRepository {
  list(
    filter: MediaListFilter,
    window: PageWindow,
  ): Promise<{ items: MediaAssetRow[]; total: number }>;
  findById(database: Database, mediaAssetId: string): Promise<MediaAssetRow | null>;
  /** Every game, category, collection and ad campaign that uses the asset, games in the bin included. */
  usageOf(database: Database, mediaAssetId: string): Promise<MediaUsageRow[]>;
  /** The public pages that show the asset's alt text: public games' screenshots, published posts' images. */
  publicPlacesOf(database: Database, mediaAssetId: string): Promise<MediaPublicPlaces>;
  /** Change alt text or title if the asset still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    mediaAssetId: string,
    change: { altText?: string | undefined; title?: string | undefined },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  softDelete(transaction: Transaction, mediaAssetId: string, now: Date): Promise<void>;
}

const ASSET_SELECT = {
  id: true,
  kind: true,
  status: true,
  storagePrefix: true,
  originalFileName: true,
  mimeType: true,
  width: true,
  height: true,
  sizeBytes: true,
  variants: true,
  altText: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function createMediaRepository(database: DatabaseClient): MediaRepository {
  return {
    async list({ kind, status, q, sort }, window) {
      const where = {
        deletedAt: null,
        ...(kind === undefined ? {} : { kind }),
        ...(status === undefined ? {} : { status }),
        ...(q === undefined
          ? {}
          : {
              OR: [
                { title: { contains: q, mode: 'insensitive' as const } },
                { altText: { contains: q, mode: 'insensitive' as const } },
                { originalFileName: { contains: q, mode: 'insensitive' as const } },
              ],
            }),
      };
      const [items, total] = await Promise.all([
        database.mediaAsset.findMany({
          where,
          select: ASSET_SELECT,
          orderBy: [{ [sort.field]: sort.direction }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.mediaAsset.count({ where }),
      ]);
      return { items, total };
    },

    async findById(client, mediaAssetId) {
      return client.mediaAsset.findFirst({
        where: { id: mediaAssetId, deletedAt: null },
        select: ASSET_SELECT,
      });
    },

    async usageOf(client, mediaAssetId) {
      const [games, icons, banners, covers, campaigns] = await Promise.all([
        client.gameMedia.findMany({
          where: { mediaAssetId },
          select: { role: true, game: { select: { id: true, title: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        client.category.findMany({
          where: { iconMediaId: mediaAssetId, deletedAt: null },
          select: { id: true, name: true },
        }),
        client.category.findMany({
          where: { bannerMediaId: mediaAssetId, deletedAt: null },
          select: { id: true, name: true },
        }),
        client.collection.findMany({
          where: { coverMediaId: mediaAssetId, deletedAt: null },
          select: { id: true, title: true },
        }),
        client.adCampaign.findMany({
          where: { imageMediaId: mediaAssetId },
          select: { id: true, name: true },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return [
        ...games.map(({ role, game }) => ({
          type: 'GAME' as const,
          id: game.id,
          title: game.title,
          role,
        })),
        ...icons.map(({ id, name }) => ({
          type: 'CATEGORY' as const,
          id,
          title: name,
          role: 'ICON',
        })),
        ...banners.map(({ id, name }) => ({
          type: 'CATEGORY' as const,
          id,
          title: name,
          role: 'BANNER',
        })),
        ...covers.map(({ id, title }) => ({
          type: 'COLLECTION' as const,
          id,
          title,
          role: 'COVER',
        })),
        ...campaigns.map(({ id, name }) => ({
          type: 'AD_CAMPAIGN' as const,
          id,
          title: name,
          role: 'IMAGE',
        })),
      ];
    },

    async publicPlacesOf(client, mediaAssetId) {
      const [games, posts] = await Promise.all([
        client.game.findMany({
          where: { ...PUBLIC_GAME_WHERE, media: { some: { mediaAssetId, role: 'SCREENSHOT' } } },
          select: { slug: true },
          orderBy: { slug: 'asc' },
        }),
        client.blogPost.findMany({
          where: {
            featuredMediaId: mediaAssetId,
            status: 'PUBLISHED',
            publishedAt: { not: null },
            deletedAt: null,
          },
          select: { slug: true },
          orderBy: { slug: 'asc' },
        }),
      ]);
      return {
        gameSlugs: games.map((game) => game.slug),
        blogPostSlugs: posts.map((post) => post.slug),
      };
    },

    async update(transaction, mediaAssetId, { altText, title }, readUpdatedAt, now) {
      const { count } = await transaction.mediaAsset.updateMany({
        where: { id: mediaAssetId, deletedAt: null, updatedAt: readUpdatedAt },
        data: {
          ...(altText === undefined ? {} : { altText }),
          ...(title === undefined ? {} : { title }),
          updatedAt: now,
        },
      });
      return count === 1;
    },

    async softDelete(transaction, mediaAssetId, now) {
      await transaction.mediaAsset.update({
        where: { id: mediaAssetId },
        data: { deletedAt: now, updatedAt: now },
      });
    },
  };
}
