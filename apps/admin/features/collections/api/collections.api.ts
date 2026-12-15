import {
  AdminCollectionSchema,
  AdminCollectionSummarySchema,
  type AdminCollection,
  type AdminCollectionSummary,
  type CreateCollectionBodySchema,
  type ListCollectionsQuery,
  type ReplaceCollectionGamesBody,
  type UpdateCollectionBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the collection routes (kyp/backend/api-design.md, collections; decision BE-0016). No React
 * here: the hooks that cache them are in collections.queries.ts. Every route needs `collections.manage`.
 */

function collectionPath(collectionId: string): string {
  return `/collections/${encodeURIComponent(collectionId)}`;
}

/** `GET /collections`: a page of collections, searched by title or slug, filtered by status. */
export function listCollections(
  params: ListCollectionsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminCollectionSummary>> {
  return apiClient.list('/collections', AdminCollectionSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /collections/:id`: one collection with its description and its games in order. */
export function getCollection(
  collectionId: string,
  signal?: AbortSignal,
): Promise<AdminCollection> {
  return apiClient.get(collectionPath(collectionId), AdminCollectionSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewCollectionBody = z.input<typeof CreateCollectionBodySchema>;

/** `POST /collections`. A slug another collection uses is `409 SLUG_TAKEN`. */
export function createCollection(body: NewCollectionBody): Promise<AdminCollection> {
  return apiClient.send('POST', '/collections', AdminCollectionSchema, { body });
}

/** `PATCH /collections/:id`: changes some fields, with the `updatedAt` that was loaded. */
export function updateCollection(
  collectionId: string,
  body: UpdateCollectionBody,
): Promise<AdminCollection> {
  return apiClient.send('PATCH', collectionPath(collectionId), AdminCollectionSchema, { body });
}

/** `PUT /collections/:id/games`: the whole list of games, in order, with the `updatedAt` loaded. */
export function replaceCollectionGames(
  collectionId: string,
  body: ReplaceCollectionGamesBody,
): Promise<AdminCollection> {
  return apiClient.send('PUT', `${collectionPath(collectionId)}/games`, AdminCollectionSchema, {
    body,
  });
}

/** `DELETE /collections/:id`. The games stay; only the list goes. */
export function deleteCollection(collectionId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', collectionPath(collectionId));
}
