/**
 * Game ratings, `/v1/games/{slug}/rating` (kyp/backend/api-design.md, games; decision BE-0022). The voter is
 * the logged-in player, or else the anonymous voter cookie, which is set only when a visitor votes. When a
 * request carries both, the visitor's votes join the player's first and the cookie is cleared.
 */
import {
  dataOf,
  GameRatingSchema,
  PublicGameParamsSchema,
  SetRatingBodySchema,
} from '@zappyo/validation';
import type { FastifyReply, FastifyRequest } from 'fastify';

import {
  clearSessionCookie,
  RATING_VOTER_MAX_AGE_SECONDS,
  readSessionToken,
  setSessionCookie,
  type SessionCookie,
} from '../../common/auth/session-cookie.js';
import { generateToken, type VoterHasher } from '../../common/crypto/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { Voter } from './ratings.repository.js';
import type { RatingsService } from './ratings.service.js';

export interface RatingsRoutesOptions {
  ratings: RatingsService;
  voterCookie: SessionCookie;
  hashVoter: VoterHasher;
}

export function registerRatingsRoutes(
  app: ZappyoApp,
  { ratings, voterCookie, hashVoter }: RatingsRoutesOptions,
): void {
  /** Who votes on this request: the player, else the visitor of the voter cookie, else nobody yet. */
  async function voterOf(request: FastifyRequest, reply: FastifyReply): Promise<Voter | null> {
    const voterToken = readSessionToken(request, voterCookie);
    const session = request.playerSession;
    if (session !== null) {
      if (voterToken !== null) {
        await ratings.mergeVisitorIntoPlayer(hashVoter(voterToken), session.playerUserId);
        clearSessionCookie(reply, voterCookie);
      }
      return { playerUserId: session.playerUserId };
    }
    return voterToken === null ? null : { visitorHash: hashVoter(voterToken) };
  }

  app.get('/v1/games/:slug/rating', {
    config: { player: 'optional', feature: 'ratings' },
    schema: {
      summary: "The game's rating and this voter's own vote",
      tags: ['games'],
      params: PublicGameParamsSchema,
      response: { 200: dataOf(GameRatingSchema) },
    },
    handler: async (request, reply) => ({
      data: await ratings.get(request.params.slug, await voterOf(request, reply)),
    }),
  });

  app.put('/v1/games/:slug/rating', {
    config: { player: 'optional', rateLimit: 'rating', feature: 'ratings' },
    schema: {
      summary: 'Like (1) or dislike (-1) the game, or change the vote',
      tags: ['games'],
      params: PublicGameParamsSchema,
      body: SetRatingBodySchema,
      response: { 200: dataOf(GameRatingSchema) },
    },
    handler: async (request, reply) => {
      const { slug } = request.params;
      const voter = await voterOf(request, reply);
      if (voter !== null && 'playerUserId' in voter) {
        return {
          data: await ratings.set(slug, voter, request.body.value, requestContextOf(request)),
        };
      }
      // A visitor: the voter cookie is created with their first vote, and set again on every vote so a
      // visitor who keeps voting keeps their votes. Only after the vote is saved (not for a missing game).
      const token = readSessionToken(request, voterCookie) ?? generateToken();
      const data = await ratings.set(
        slug,
        { visitorHash: hashVoter(token) },
        request.body.value,
        requestContextOf(request),
      );
      setSessionCookie(reply, voterCookie, token, RATING_VOTER_MAX_AGE_SECONDS);
      return { data };
    },
  });

  app.delete('/v1/games/:slug/rating', {
    config: { player: 'optional', rateLimit: 'rating', feature: 'ratings' },
    schema: {
      summary: 'Take back the vote (taking back none changes nothing)',
      tags: ['games'],
      params: PublicGameParamsSchema,
      response: { 200: dataOf(GameRatingSchema) },
    },
    handler: async (request, reply) => ({
      data: await ratings.remove(
        request.params.slug,
        await voterOf(request, reply),
        requestContextOf(request),
      ),
    }),
  });
}
