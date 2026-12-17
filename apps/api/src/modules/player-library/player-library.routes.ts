/**
 * The player's library, `/v1/me/…` (kyp/backend/api-design.md, player-library). HTTP only: the rules are in
 * the services. Every route needs a player (`config.player: 'required'`, checked at startup); favorites
 * also need a confirmed email.
 */
import {
  dataOf,
  FavoriteSlugsSchema,
  FavoritesSyncBodySchema,
  listOf,
  PaginationQuerySchema,
  PublicGameSummarySchema,
  RecentlyPlayedEntrySchema,
  RecentlyPlayedSyncBodySchema,
  SlugParamsSchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requirePlayerSession, requireVerifiedPlayer } from '../../common/auth/player-session.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { FavoritesService } from './favorites.service.js';
import type { RecentlyPlayedService } from './recently-played.service.js';

export interface PlayerLibraryRoutesOptions {
  favorites: FavoritesService;
  recentlyPlayed: RecentlyPlayedService;
}

export function registerPlayerLibraryRoutes(
  app: ZappyoApp,
  { favorites, recentlyPlayed }: PlayerLibraryRoutesOptions,
): void {
  app.get('/v1/me/favorites', {
    config: { player: 'required' },
    schema: {
      summary: 'My favorite games that players can see, newest first',
      tags: ['player-library'],
      querystring: PaginationQuerySchema,
      response: { 200: listOf(PublicGameSummarySchema) },
    },
    handler: (request) =>
      favorites.list(requireVerifiedPlayer(request).playerUserId, request.query),
  });

  app.put('/v1/me/favorites/:slug', {
    config: { player: 'required', feature: 'favorites' },
    schema: {
      summary: 'Add a favorite (adding it again changes nothing)',
      tags: ['player-library'],
      params: SlugParamsSchema,
    },
    handler: async (request, reply) => {
      await favorites.add(requireVerifiedPlayer(request).playerUserId, request.params.slug);
      return reply.code(204).send();
    },
  });

  app.delete('/v1/me/favorites/:slug', {
    config: { player: 'required', feature: 'favorites' },
    schema: {
      summary: 'Remove a favorite (removing one that is not there changes nothing)',
      tags: ['player-library'],
      params: SlugParamsSchema,
    },
    handler: async (request, reply) => {
      await favorites.remove(requireVerifiedPlayer(request).playerUserId, request.params.slug);
      return reply.code(204).send();
    },
  });

  app.post('/v1/me/favorites/sync', {
    config: { player: 'required', feature: 'favorites' },
    schema: {
      summary: "Merge the browser's favorites into the account; answers every favorite slug",
      tags: ['player-library'],
      body: FavoritesSyncBodySchema,
      response: { 200: dataOf(FavoriteSlugsSchema) },
    },
    handler: async (request) => ({
      data: {
        slugs: await favorites.sync(
          requireVerifiedPlayer(request).playerUserId,
          request.body.slugs,
        ),
      },
    }),
  });

  app.get('/v1/me/recently-played', {
    config: { player: 'required' },
    schema: {
      summary: 'My recently played games that players can see, newest first',
      tags: ['player-library'],
      response: { 200: dataOf(z.array(RecentlyPlayedEntrySchema)) },
    },
    handler: async (request) => ({
      data: await recentlyPlayed.list(requirePlayerSession(request).playerUserId),
    }),
  });

  app.post('/v1/me/recently-played/sync', {
    config: { player: 'required' },
    schema: {
      summary: "Merge plays (the browser's list, or one new play); answers the list",
      tags: ['player-library'],
      body: RecentlyPlayedSyncBodySchema,
      response: { 200: dataOf(z.array(RecentlyPlayedEntrySchema)) },
    },
    handler: async (request) => ({
      data: await recentlyPlayed.sync(
        requirePlayerSession(request).playerUserId,
        request.body.plays,
      ),
    }),
  });
}
