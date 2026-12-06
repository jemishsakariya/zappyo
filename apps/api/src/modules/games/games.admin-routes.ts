/**
 * Admin game routes, `/v1/admin/games…` (kyp/backend/api-design.md, games): the table, create, the edit
 * form, the bin, duplicate, media roles and runtime configuration. HTTP only: the rules are in the
 * service. Publication, builds, the external URL, bulk actions and manual order are added by later steps.
 */
import {
  AdminGameListItemSchema,
  AdminGameSchema,
  CreateGameBodySchema,
  dataOf,
  GameMediaListSchema,
  GameParamsSchema,
  listOf,
  ListGamesQuerySchema,
  PutGameMediaBodySchema,
  PutRuntimeConfigBodySchema,
  RuntimeConfigSchema,
  UpdateGameBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { GamesService } from './games.service.js';

const TAGS = ['games'];
const GameBody = dataOf(AdminGameSchema);

export function registerGamesRoutes(app: ZappyoApp, { service }: { service: GamesService }): void {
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
      response: { 200: GameMediaListSchema },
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
}
