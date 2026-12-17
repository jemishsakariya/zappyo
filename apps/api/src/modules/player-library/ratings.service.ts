/**
 * Game ratings (kyp/backend/api-design.md, games; decision BE-0022): one like or dislike per voter per game.
 * The routes decide who the voter is (the player, or the anonymous voter cookie); this service only takes
 * public games and answers the voter's vote with the game's summary.
 */
import { ratingSummaryOf, type GameRating, type RatingValue } from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { ApiEventRecorder } from '../analytics/index.js';
import type { LibraryGamesRepository } from './library.repository.js';
import type { RatingsRepository, Voter } from './ratings.repository.js';

export interface RatingsService {
  /** The voter's vote (none without a voter) and the game's summary. */
  get(slug: string, voter: Voter | null): Promise<GameRating>;
  set(slug: string, voter: Voter, value: RatingValue, context: RequestContext): Promise<GameRating>;
  remove(slug: string, voter: Voter | null, context: RequestContext): Promise<GameRating>;
  /** After login: the visitor's votes join the player's (the player's own vote wins). */
  mergeVisitorIntoPlayer(visitorHash: string, playerUserId: string): Promise<void>;
}

export interface RatingsServiceDependencies {
  repository: RatingsRepository;
  games: LibraryGamesRepository;
  /** The fewest votes a shown rating needs (settings group `player`). */
  readRatingMinimum: () => Promise<number>;
  /** Records `rating_set` for analytics when a vote changed (P7-BE-02); never fails the request. */
  recordEvent: ApiEventRecorder;
}

export function createRatingsService({
  repository,
  games,
  readRatingMinimum,
  recordEvent,
}: RatingsServiceDependencies): RatingsService {
  /** The id of a public game; `404` for anything else, whatever the reason. */
  async function requireGameId(slug: string): Promise<string> {
    const gameId = (await games.findPublicGameIds([slug])).get(slug);
    if (gameId === undefined) {
      throw new NotFoundError('NOT_FOUND', 'This game does not exist.');
    }
    return gameId;
  }

  async function answer(gameId: string, voter: Voter | null): Promise<GameRating> {
    const [myVote, counts, minimum] = await Promise.all([
      voter === null ? Promise.resolve(null) : repository.voteOf(gameId, voter),
      repository.countsOf(gameId),
      readRatingMinimum(),
    ]);
    return { myVote, summary: ratingSummaryOf(counts.likes, counts.dislikes, minimum) };
  }

  return {
    async get(slug, voter) {
      return answer(await requireGameId(slug), voter);
    },

    async set(slug, voter, value, context) {
      const gameId = await requireGameId(slug);
      const previousValue = await repository.setVote(gameId, voter, value);
      if (previousValue !== value) {
        await recordEvent(
          { name: 'rating_set', properties: { gameId, value, previousValue } },
          context,
        );
      }
      return answer(gameId, voter);
    },

    async remove(slug, voter, context) {
      const gameId = await requireGameId(slug);
      const previousValue = voter === null ? null : await repository.removeVote(gameId, voter);
      if (previousValue !== null) {
        await recordEvent(
          { name: 'rating_set', properties: { gameId, value: null, previousValue } },
          context,
        );
      }
      return answer(gameId, voter);
    },

    async mergeVisitorIntoPlayer(visitorHash, playerUserId) {
      await repository.mergeVisitorIntoPlayer(visitorHash, playerUserId);
    },
  };
}
