/**
 * Build routes, `/v1/admin/games/{gameId}/builds…` (kyp/backend/api-design.md, game-builds). HTTP only:
 * the rules are in the service. Reading needs `games.view`; changing, retrying and cancelling need
 * `builds.upload`; a preview URL needs `games.preview`; activating needs `builds.activate`; deleting
 * needs `builds.delete`.
 */
import {
  ActivateBuildResultSchema,
  AdminBuildSchema,
  AdminBuildSummarySchema,
  BuildParamsSchema,
  dataOf,
  GameParamsSchema,
  listOf,
  ListBuildsQuerySchema,
  PreviewTokenSchema,
  UpdateBuildBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { GameBuildsService } from './game-builds.service.js';

const TAGS = ['game-builds'];
const BUILD_URL = '/v1/admin/games/:gameId/builds/:buildId';

export function registerGameBuildsRoutes(
  app: ZappyoApp,
  { service }: { service: GameBuildsService },
): void {
  app.get('/v1/admin/games/:gameId/builds', {
    config: { permission: 'games.view' },
    schema: {
      summary: "A game's builds, newest version first",
      tags: TAGS,
      params: GameParamsSchema,
      querystring: ListBuildsQuerySchema,
      response: { 200: listOf(AdminBuildSummarySchema) },
    },
    handler: async (request) => service.list(request.params.gameId, request.query),
  });

  app.get(BUILD_URL, {
    config: { permission: 'games.view' },
    schema: {
      summary:
        'One build with its stage, progress, scan result and log (polled while it is processed)',
      tags: TAGS,
      params: BuildParamsSchema,
      response: { 200: dataOf(AdminBuildSchema) },
    },
    handler: async (request) => ({
      data: await service.get(request.params.gameId, request.params.buildId),
    }),
  });

  app.patch(BUILD_URL, {
    config: { permission: 'builds.upload' },
    schema: {
      summary: 'Change the entry point, the engine or the version note',
      tags: TAGS,
      params: BuildParamsSchema,
      body: UpdateBuildBodySchema,
      response: { 200: dataOf(AdminBuildSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post(`${BUILD_URL}/retry`, {
    config: { permission: 'builds.upload' },
    schema: {
      summary: 'Process a failed build again',
      tags: TAGS,
      params: BuildParamsSchema,
      response: { 200: dataOf(AdminBuildSchema) },
    },
    handler: async (request) => ({
      data: await service.retry(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        requestContextOf(request),
      ),
    }),
  });

  app.post(`${BUILD_URL}/cancel`, {
    config: { permission: 'builds.upload' },
    schema: {
      summary: 'Cancel a build that is waiting or being processed',
      tags: TAGS,
      params: BuildParamsSchema,
      response: { 200: dataOf(AdminBuildSchema) },
    },
    handler: async (request) => ({
      data: await service.cancel(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        requestContextOf(request),
      ),
    }),
  });

  app.post(`${BUILD_URL}/activate`, {
    config: { permission: 'builds.activate' },
    schema: {
      summary: 'Make this build the live one: a new version, or a rollback to an older one',
      tags: TAGS,
      params: BuildParamsSchema,
      response: { 200: dataOf(ActivateBuildResultSchema) },
    },
    handler: async (request) => ({
      data: await service.activate(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        requestContextOf(request),
      ),
    }),
  });

  app.delete(BUILD_URL, {
    config: { permission: 'builds.delete' },
    schema: {
      summary: "Delete an inactive build's files; the version stays in the history",
      tags: TAGS,
      params: BuildParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post(`${BUILD_URL}/preview-token`, {
    config: { permission: 'games.preview' },
    schema: {
      summary: 'A private preview URL for a ready build, valid for 15 minutes',
      tags: TAGS,
      params: BuildParamsSchema,
      response: { 200: dataOf(PreviewTokenSchema) },
    },
    handler: async (request) => ({
      data: await service.createPreview(
        requireAdminSession(request),
        request.params.gameId,
        request.params.buildId,
        requestContextOf(request),
      ),
    }),
  });
}
