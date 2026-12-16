/**
 * Tag routes, `/v1/admin/tags…` (kyp/backend/api-design.md, tags). HTTP only: the rules are in the
 * service. Every route needs `tags.manage`; the list also answers an admin with `games.edit`, which the
 * service checks (`TAG_LIST_PERMISSIONS`).
 */
import {
  AdminTagSchema,
  CreateTagBodySchema,
  dataOf,
  listOf,
  ListTagsQuerySchema,
  MergeTagBodySchema,
  TagParamsSchema,
  UpdateTagBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { TagsService } from './tags.service.js';

const TAGS = ['tags'];
const PERMISSION = 'tags.manage';

export function registerTagsRoutes(app: ZappyoApp, { service }: { service: TagsService }): void {
  // Read by the tags screen and by the game editor's tags field: the service checks the permission.
  app.get('/v1/admin/tags', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'List and search tags',
      tags: TAGS,
      querystring: ListTagsQuerySchema,
      response: { 200: listOf(AdminTagSchema) },
    },
    handler: async (request) => service.list(requireAdminSession(request), request.query),
  });

  app.post('/v1/admin/tags', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a tag',
      tags: TAGS,
      body: CreateTagBodySchema,
      response: { 201: dataOf(AdminTagSchema) },
    },
    handler: async (request, reply) => {
      const tag = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: tag });
    },
  });

  app.get('/v1/admin/tags/:tagId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One tag',
      tags: TAGS,
      params: TagParamsSchema,
      response: { 200: dataOf(AdminTagSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.tagId) }),
  });

  app.patch('/v1/admin/tags/:tagId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a tag',
      tags: TAGS,
      params: TagParamsSchema,
      body: UpdateTagBodySchema,
      response: { 200: dataOf(AdminTagSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.tagId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/tags/:tagId/merge', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Give every game of this tag the target tag, then delete this one',
      tags: TAGS,
      params: TagParamsSchema,
      body: MergeTagBodySchema,
      response: { 200: dataOf(AdminTagSchema) },
    },
    handler: async (request) => ({
      data: await service.merge(
        requireAdminSession(request),
        request.params.tagId,
        request.body.targetTagId,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/tags/:tagId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a tag and take it off every game',
      tags: TAGS,
      params: TagParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.tagId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
