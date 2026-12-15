/**
 * Media library routes, `/v1/admin/media…` (kyp/backend/api-design.md, media). HTTP only: the rules are in
 * the service. Every route needs `media.manage`, except the list: it asks for a full session and the service
 * also lets the forms with a media picker (`games.edit`, `categories.manage`, `collections.manage`) read it.
 */
import {
  AdminMediaAssetDetailSchema,
  AdminMediaAssetSchema,
  dataOf,
  listOf,
  ListMediaQuerySchema,
  MediaAssetParamsSchema,
  UpdateMediaAssetBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { MediaService } from './media.service.js';

const TAGS = ['media'];
const PERMISSION = 'media.manage';

export function registerMediaRoutes(app: ZappyoApp, { service }: { service: MediaService }): void {
  app.get('/v1/admin/media', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'The media library',
      tags: TAGS,
      querystring: ListMediaQuerySchema,
      response: { 200: listOf(AdminMediaAssetSchema) },
    },
    handler: async (request) => service.list(requireAdminSession(request), request.query),
  });

  app.get('/v1/admin/media/:mediaAssetId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One file, with its variants and where it is used',
      tags: TAGS,
      params: MediaAssetParamsSchema,
      response: { 200: dataOf(AdminMediaAssetDetailSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.mediaAssetId) }),
  });

  app.patch('/v1/admin/media/:mediaAssetId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change alt text or title',
      tags: TAGS,
      params: MediaAssetParamsSchema,
      body: UpdateMediaAssetBodySchema,
      response: { 200: dataOf(AdminMediaAssetDetailSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.mediaAssetId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/media/:mediaAssetId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a file that nothing uses',
      tags: TAGS,
      params: MediaAssetParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.mediaAssetId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
