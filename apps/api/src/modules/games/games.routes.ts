/**
 * Public game routes, `/v1/games…` (kyp/backend/api-design.md, games; decisions BE-0011 and BE-0013): the
 * lists, one game's page, its related games and how to play it.
 */
import {
  dataOf,
  GamePlaySchema,
  GamesLookupBodySchema,
  listOf,
  ListPublicGamesQuerySchema,
  PublicGameParamsSchema,
  PublicGameSchema,
  PublicGameSummarySchema,
  RelatedGamesQuerySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicGamesService } from './games.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8): the website's cache is the main one. */
const PUBLIC_ITEM_CACHE_CONTROL = 'public, max-age=60';
/** `…/play` follows a new active build quickly (caching.md section 8). */
const PLAY_CACHE_CONTROL = 'public, max-age=30';

export function registerPublicGamesRoutes(
  app: ZappyoApp,
  { service }: { service: PublicGamesService },
): void {
  app.get('/v1/games', {
    schema: {
      summary: 'Published games, filtered and in a public order',
      tags: ['games'],
      querystring: ListPublicGamesQuerySchema,
      response: { 200: listOf(PublicGameSummarySchema) },
    },
    handler: async (request, reply) => {
      const page = await service.list(request.query);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send(page);
    },
  });

  app.post('/v1/games/lookup', {
    schema: {
      summary: 'The tiles of the public games among these slugs, in the order given',
      tags: ['games'],
      body: GamesLookupBodySchema,
      response: { 200: z.object({ data: z.array(PublicGameSummarySchema) }) },
    },
    handler: async (request, reply) => {
      const games = await service.lookup(request.body.slugs);
      // A browser's own list: not worth keeping anywhere on the way.
      return reply.header('cache-control', 'no-store').send({ data: games });
    },
  });

  app.get('/v1/games/:slug', {
    schema: {
      summary: 'One published game: its page and how to play it',
      tags: ['games'],
      params: PublicGameParamsSchema,
      response: { 200: dataOf(PublicGameSchema) },
    },
    handler: async (request, reply) => {
      const game = await service.getBySlug(request.params.slug);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send({ data: game });
    },
  });

  app.get('/v1/games/:slug/related', {
    schema: {
      summary: 'Published games related to a published game, best first',
      tags: ['games'],
      params: PublicGameParamsSchema,
      querystring: RelatedGamesQuerySchema,
      response: { 200: z.object({ data: z.array(PublicGameSummarySchema) }) },
    },
    handler: async (request, reply) => {
      const games = await service.listRelated(request.params.slug, request.query.limit);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send({ data: games });
    },
  });

  app.get('/v1/games/:slug/play', {
    schema: {
      summary: 'How to play a published game: its active build or address and its settings',
      tags: ['games'],
      params: PublicGameParamsSchema,
      response: { 200: dataOf(GamePlaySchema) },
    },
    handler: async (request, reply) => {
      const play = await service.getPlay(request.params.slug);
      return reply.header('cache-control', PLAY_CACHE_CONTROL).send({ data: play });
    },
  });
}
