/**
 * Turns collection rows into the admin and public contracts (decision BE-0016). Media keys become URLs here.
 * Only the public functions decide what the public sees of a collection.
 */
import type { PublicUrls } from '@zappyo/storage';
import type {
  AdminCollection,
  AdminCollectionGame,
  AdminCollectionSummary,
  PublicCollectionListItem,
} from '@zappyo/validation';

import { readyImageUrlOf, toMediaAssetSummary } from '../../common/media/media-urls.js';
import type {
  CollectionGameRow,
  CollectionRow,
  CollectionSummaryRow,
  PublicCollectionRow,
} from './collections.repository.js';

type Urls = Pick<PublicUrls, 'media'>;

export function toAdminCollectionSummary(
  row: CollectionSummaryRow,
  publicUrls: Urls,
): AdminCollectionSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    isIndexable: row.isIndexable,
    coverMediaId: row.coverMediaId,
    cover: row.coverMedia === null ? null : toMediaAssetSummary(row.coverMedia, publicUrls),
    gamesCount: row._count.games,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminCollectionGame(row: CollectionGameRow, publicUrls: Urls): AdminCollectionGame {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    isVisibleToPlayers: row.isVisibleToPlayers,
    thumbnail: row.thumbnail === null ? null : toMediaAssetSummary(row.thumbnail, publicUrls),
  };
}

export function toAdminCollection(
  row: CollectionRow,
  games: readonly CollectionGameRow[],
  publicUrls: Urls,
): AdminCollection {
  return {
    ...toAdminCollectionSummary(row, publicUrls),
    descriptionHtml: row.descriptionHtml,
    games: games.map((game) => toAdminCollectionGame(game, publicUrls)),
  };
}

/** What the audit log keeps of a collection. */
export function auditSnapshot(row: CollectionRow): Record<string, unknown> {
  return {
    slug: row.slug,
    title: row.title,
    status: row.status,
    isIndexable: row.isIndexable,
    coverMediaId: row.coverMediaId,
  };
}

/** A published collection as the public sees it; `null` when it was never given a publication date. */
export function toPublicCollectionListItem(
  row: PublicCollectionRow,
  publicUrls: Urls,
): PublicCollectionListItem | null {
  if (row.publishedAt === null) {
    return null;
  }
  return {
    slug: row.slug,
    title: row.title,
    coverUrl: readyImageUrlOf(row.coverMedia, publicUrls),
    coverAltText: row.coverMedia?.altText ?? '',
    isIndexable: row.isIndexable,
    gamesCount: row.publicGamesCount,
    publishedAt: row.publishedAt.toISOString(),
  };
}
