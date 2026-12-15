import type {
  AdminCollection,
  AdminCollectionSummary,
  ListCollectionsQuery,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { sampleSectionGame } from './homepage-samples';

/** Sample collections for the collections tests. */

export function sampleCollectionSummary(
  overrides: Partial<AdminCollectionSummary> = {},
): AdminCollectionSummary {
  const id = overrides.id ?? 'racing-picks';
  return {
    id,
    slug: id,
    title: 'Racing picks',
    status: 'PUBLISHED',
    isIndexable: true,
    coverMediaId: null,
    cover: null,
    gamesCount: 2,
    publishedAt: '2026-12-01T10:00:00.000Z',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Racing picks (published, Car Racing and the hidden Car Wash). */
export function sampleCollection(overrides: Partial<AdminCollection> = {}): AdminCollection {
  return {
    ...sampleCollectionSummary(),
    descriptionHtml: '<p>Fast games.</p>',
    games: [
      sampleSectionGame({ id: 'car-racing', title: 'Car Racing' }),
      sampleSectionGame({
        id: 'car-wash',
        title: 'Car Wash',
        status: 'DRAFT',
        isVisibleToPlayers: false,
      }),
    ],
    ...overrides,
  };
}

/** Answers a list request as the API would: the collections matching `q` and `status`, one page. */
export function collectionPage(
  collections: readonly AdminCollectionSummary[],
  params: ListCollectionsQuery,
): ListResult<AdminCollectionSummary> {
  const q = params.q?.toLowerCase();
  const matching = collections.filter(
    (collection) =>
      (q === undefined || collection.title.toLowerCase().includes(q)) &&
      (params.status === undefined || collection.status === params.status),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
