/**
 * Saved progress, `/v1/me/progress/{slug}` (kyp/backend/api-design.md, player-library; decision BE-0023).
 * HTTP only: the rules are in the service. A signed-in player with a confirmed email (decision BE-0020).
 */
import {
  dataOf,
  SavedProgressSchema,
  SaveProgressBodySchema,
  SlugParamsSchema,
} from '@zappyo/validation';

import { requireVerifiedPlayer } from '../../common/auth/player-session.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { ProgressService } from './progress.service.js';

export interface ProgressRoutesOptions {
  progress: ProgressService;
}

export function registerProgressRoutes(app: ZappyoApp, { progress }: ProgressRoutesOptions): void {
  app.get('/v1/me/progress/:slug', {
    config: { player: 'required' },
    schema: {
      summary: 'My saved progress in a game (two nulls when there is none)',
      tags: ['player-library'],
      params: SlugParamsSchema,
      response: { 200: dataOf(SavedProgressSchema) },
    },
    handler: async (request) => ({
      data: await progress.load(requireVerifiedPlayer(request).playerUserId, request.params.slug),
    }),
  });

  app.put('/v1/me/progress/:slug', {
    config: { player: 'required' },
    schema: {
      summary: 'Save my progress in a game, replacing the last save (null clears it)',
      tags: ['player-library'],
      params: SlugParamsSchema,
      body: SaveProgressBodySchema,
      response: { 200: dataOf(SavedProgressSchema) },
    },
    handler: async (request) => ({
      data: await progress.save(
        requireVerifiedPlayer(request).playerUserId,
        request.params.slug,
        request.body.data,
      ),
    }),
  });
}
