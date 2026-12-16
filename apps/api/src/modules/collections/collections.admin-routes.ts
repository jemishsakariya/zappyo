/**
 * Collection routes, `/v1/admin/collections…` (kyp/backend/api-design.md, collections). HTTP only: the rules
 * are in the service. Every route needs `collections.manage`.
 */
import {
  AdminCollectionSchema,
  AdminCollectionSummarySchema,
  CollectionParamsSchema,
  CreateCollectionBodySchema,
  dataOf,
  listOf,
  ListCollectionsQuerySchema,
  ReplaceCollectionGamesBodySchema,
  UpdateCollectionBodySchema,
} from '@zappyo/validation';

import { requireAdminSession, requireAnyPermission } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { CollectionsService } from './collections.service.js';

const TAGS = ['collections'];
const PERMISSION = 'collections.manage';

export function registerCollectionsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: CollectionsService },
): void {
  app.get('/v1/admin/collections', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List and search collections',
      tags: TAGS,
      querystring: ListCollectionsQuerySchema,
      response: { 200: listOf(AdminCollectionSummarySchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/collections', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a collection',
      tags: TAGS,
      body: CreateCollectionBodySchema,
      response: { 201: dataOf(AdminCollectionSchema) },
    },
    handler: async (request, reply) => {
      const collection = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: collection });
    },
  });

  // An SEO Manager reads the collection to see it beside its SEO card, read only (decision 0025 point 3).
  app.get('/v1/admin/collections/:collectionId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'One collection with its games in order (collections.manage or seo.manage)',
      tags: TAGS,
      params: CollectionParamsSchema,
      response: { 200: dataOf(AdminCollectionSchema) },
    },
    handler: async (request) => {
      requireAnyPermission(request, [PERMISSION, 'seo.manage']);
      return { data: await service.get(request.params.collectionId) };
    },
  });

  app.patch('/v1/admin/collections/:collectionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a collection, publish it or move it back to draft',
      tags: TAGS,
      params: CollectionParamsSchema,
      body: UpdateCollectionBodySchema,
      response: { 200: dataOf(AdminCollectionSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.collectionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.put('/v1/admin/collections/:collectionId/games', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Replace the ordered game list of a collection',
      tags: TAGS,
      params: CollectionParamsSchema,
      body: ReplaceCollectionGamesBodySchema,
      response: { 200: dataOf(AdminCollectionSchema) },
    },
    handler: async (request) => ({
      data: await service.replaceGames(
        requireAdminSession(request),
        request.params.collectionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/collections/:collectionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a collection',
      tags: TAGS,
      params: CollectionParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.collectionId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
