/**
 * Admin game routes, `/v1/admin/games…` (kyp/backend/api-design.md, games): the table, create, the edit
 * form, the bin, duplicate, media roles, runtime configuration and publication. HTTP only: the rules are
 * in the service (the external URL in `external-source.service.ts`), bulk actions in
 * `games-bulk.service.ts`. Builds are the game-builds module.
 */
import {
  AdminGameListItemSchema,
  AdminGameSchema,
  BulkGamesBodySchema,
  BulkGamesResultSchema,
  CreateGameBodySchema,
  dataOf,
  DisableGameBodySchema,
  EnableGameBodySchema,
  ExternalSourceSchema,
  GameParamsSchema,
  listOf,
  ListGamesQuerySchema,
  OrderGamesBodySchema,
  PutExternalSourceBodySchema,
  PutGameMediaBodySchema,
  PublishCheckSchema,
  PutRuntimeConfigBodySchema,
  RuntimeConfigSchema,
  ScheduleGameBodySchema,
  UpdateGameBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { ExternalSourceService } from './external-source.service.js';
import type { GamesBulkService } from './games-bulk.service.js';
import type { GamesService } from './games.service.js';

const TAGS = ['games'];
const GameBody = dataOf(AdminGameSchema);

/** The status changes that take no body: path, permission, summary and service action. */
const STATUS_ROUTES = [
  {
    path: 'submit-for-review',
    permission: 'games.edit',
    summary: 'Send a draft for review (DRAFT → IN_REVIEW)',
    action: 'submitForReview',
  },
  {
    path: 'publish',
    permission: 'games.publish',
    summary: 'Publish now (422 GAME_NOT_READY lists what is missing)',
    action: 'publish',
  },
  {
    path: 'cancel-schedule',
    permission: 'games.publish',
    summary: 'Cancel a scheduled publish (SCHEDULED → DRAFT)',
    action: 'cancelSchedule',
  },
  {
    path: 'unpublish',
    permission: 'games.publish',
    summary: 'Hide a published game (PUBLISHED → HIDDEN)',
    action: 'unpublish',
  },
  {
    path: 'archive',
    permission: 'games.publish',
    summary: 'Archive a game',
    action: 'archive',
  },
] as const;

export interface GamesRouteDependencies {
  service: GamesService;
  externalSource: Pick<ExternalSourceService, 'put'>;
  bulk: GamesBulkService;
}

export function registerGamesRoutes(
  app: ZappyoApp,
  { service, externalSource, bulk }: GamesRouteDependencies,
): void {
  app.get('/v1/admin/games', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'The game table',
      tags: TAGS,
      querystring: ListGamesQuerySchema,
      response: { 200: listOf(AdminGameListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/games', {
    config: { permission: 'games.create' },
    schema: {
      summary: 'Create a draft game',
      tags: TAGS,
      body: CreateGameBodySchema,
      response: { 201: GameBody },
    },
    handler: async (request, reply) => {
      const game = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: game });
    },
  });

  app.post('/v1/admin/games/bulk', {
    // Each action needs its own permission; the service checks it before touching any game.
    config: { permission: 'authenticated' },
    schema: {
      summary:
        'Publish, hide, archive, delete or set the category of many games (a result per game)',
      tags: TAGS,
      body: BulkGamesBodySchema,
      response: { 200: BulkGamesResultSchema },
    },
    handler: async (request) => ({
      data: await bulk.run(requireAdminSession(request), request.body, requestContextOf(request)),
    }),
  });

  app.put('/v1/admin/games/order', {
    config: { permission: 'games.edit' },
    schema: {
      summary: 'Save the manual order: these games first, in this order, then every other game',
      tags: TAGS,
      body: OrderGamesBodySchema,
    },
    handler: async (request, reply) => {
      await service.reorder(requireAdminSession(request), request.body, requestContextOf(request));
      return reply.code(204).send();
    },
  });

  app.get('/v1/admin/games/:gameId', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'One game, for the edit form (also a game in the bin)',
      tags: TAGS,
      params: GameParamsSchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({ data: await service.get(request.params.gameId) }),
  });

  app.patch('/v1/admin/games/:gameId', {
    config: { permission: 'games.edit' },
    schema: {
      summary: 'Change the Basic and Content fields',
      tags: TAGS,
      params: GameParamsSchema,
      body: UpdateGameBodySchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/games/:gameId', {
    config: { permission: 'games.delete' },
    schema: { summary: 'Move a game to the bin', tags: TAGS, params: GameParamsSchema },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.gameId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/games/:gameId/restore', {
    config: { permission: 'games.delete' },
    schema: {
      summary: 'Bring a game back from the bin',
      tags: TAGS,
      params: GameParamsSchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.restore(
        requireAdminSession(request),
        request.params.gameId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/games/:gameId/delete-forever', {
    config: { permission: 'games.delete' },
    schema: {
      summary: 'Delete a game in the bin forever, with its builds and files',
      tags: TAGS,
      params: GameParamsSchema,
    },
    handler: async (request, reply) => {
      await service.deleteForever(
        requireAdminSession(request),
        request.params.gameId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/games/:gameId/duplicate', {
    config: { permission: 'games.create' },
    schema: {
      summary: 'Copy a game as a new draft, without builds',
      tags: TAGS,
      params: GameParamsSchema,
      response: { 201: GameBody },
    },
    handler: async (request, reply) => {
      const copy = await service.duplicate(
        requireAdminSession(request),
        request.params.gameId,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: copy });
    },
  });

  app.put('/v1/admin/games/:gameId/media', {
    config: { permission: 'games.edit' },
    schema: {
      summary: 'Set every media role of a game',
      tags: TAGS,
      params: GameParamsSchema,
      body: PutGameMediaBodySchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.putMedia(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/games/:gameId/runtime-config', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'Runtime configuration (the defaults while none is saved)',
      tags: TAGS,
      params: GameParamsSchema,
      response: { 200: dataOf(RuntimeConfigSchema) },
    },
    handler: async (request) => ({ data: await service.getRuntimeConfig(request.params.gameId) }),
  });

  app.put('/v1/admin/games/:gameId/runtime-config', {
    config: { permission: 'games.edit' },
    schema: {
      summary: 'Replace the runtime configuration',
      tags: TAGS,
      params: GameParamsSchema,
      body: PutRuntimeConfigBodySchema,
      response: { 200: dataOf(RuntimeConfigSchema) },
    },
    handler: async (request) => ({
      data: await service.putRuntimeConfig(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.put('/v1/admin/games/:gameId/external-source', {
    config: { permission: 'games.edit' },
    schema: {
      summary:
        "Set the external URL (Method C); it is checked at once (422 EXTERNAL_URL_INVALID keeps a published game's address)",
      tags: TAGS,
      params: GameParamsSchema,
      body: PutExternalSourceBodySchema,
      response: { 200: dataOf(ExternalSourceSchema) },
    },
    handler: async (request) => ({
      data: await externalSource.put(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/games/:gameId/publish-check', {
    config: { permission: 'games.view' },
    schema: {
      summary: 'What is still missing before publish',
      tags: TAGS,
      params: GameParamsSchema,
      response: { 200: dataOf(PublishCheckSchema) },
    },
    handler: async (request) => ({ data: await service.publishCheck(request.params.gameId) }),
  });

  for (const route of STATUS_ROUTES) {
    app.post(`/v1/admin/games/:gameId/${route.path}`, {
      config: { permission: route.permission },
      schema: {
        summary: route.summary,
        tags: TAGS,
        params: GameParamsSchema,
        response: { 200: GameBody },
      },
      handler: async (request) => ({
        data: await service.changeStatus(
          requireAdminSession(request),
          request.params.gameId,
          route.action,
          requestContextOf(request),
        ),
      }),
    });
  }

  app.post('/v1/admin/games/:gameId/schedule', {
    config: { permission: 'games.publish' },
    schema: {
      summary: 'Publish at a set time in the future',
      tags: TAGS,
      params: GameParamsSchema,
      body: ScheduleGameBodySchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.schedule(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/games/:gameId/disable', {
    config: { permission: 'games.publish' },
    schema: {
      summary: 'Emergency switch: stop serving the game at once',
      tags: TAGS,
      params: GameParamsSchema,
      body: DisableGameBodySchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.setDisabled(
        requireAdminSession(request),
        request.params.gameId,
        true,
        request.body.reason,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/games/:gameId/enable', {
    config: { permission: 'games.publish' },
    schema: {
      summary: 'Undo an emergency disable',
      tags: TAGS,
      params: GameParamsSchema,
      body: EnableGameBodySchema,
      response: { 200: GameBody },
    },
    handler: async (request) => ({
      data: await service.setDisabled(
        requireAdminSession(request),
        request.params.gameId,
        false,
        request.body.reason,
        requestContextOf(request),
      ),
    }),
  });
}
