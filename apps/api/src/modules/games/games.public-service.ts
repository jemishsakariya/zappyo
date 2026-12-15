/**
 * The public game service (decisions BE-0011 and BE-0013): what the public may see of games. A game that is
 * not public answers `404`, whatever the reason, so nothing hidden can be told apart from nothing at all.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type {
  GamePlay,
  ListPublicGamesQuery,
  PaginationMeta,
  PublicGame,
  PublicGameSummary,
} from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import { toGamePlay, toPublicGame, toPublicGameSummary } from './games.public-mapper.js';
import type { PublicGameSummaryRow, PublicGamesRepository } from './games.public-repository.js';

const NOT_FOUND_MESSAGE = 'This game does not exist.';

export interface PublicGamesDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  clock: Clock;
  repository: PublicGamesRepository;
}

export interface PublicGamesService {
  /** One page of public games, filtered and in a public order. */
  list(query: ListPublicGamesQuery): Promise<{ data: PublicGameSummary[]; meta: PaginationMeta }>;
  /** A published game with something to play; `404` for anything else. */
  getBySlug(slug: string): Promise<PublicGame>;
  /** How to play a public game; `404` for anything else. */
  getPlay(slug: string): Promise<GamePlay>;
  /** Public games related to a public game, best first; `404` when the game itself is not public. */
  listRelated(slug: string, limit: number): Promise<PublicGameSummary[]>;
  /**
   * The tiles of these games in the order given (search ranks them); a game that is not public is left out.
   */
  summariesByIds(ids: readonly string[]): Promise<PublicGameSummary[]>;
  /** The tiles of these games by id (the homepage places them); a game that is not public is left out. */
  summariesById(ids: readonly string[]): Promise<Map<string, PublicGameSummary>>;
}

export function createPublicGamesService({
  database,
  publicUrls,
  clock,
  repository,
}: PublicGamesDependencies): PublicGamesService {
  function summariesOf(rows: readonly PublicGameSummaryRow[]): PublicGameSummary[] {
    const now = clock.now();
    return rows.flatMap((row) => {
      const summary = toPublicGameSummary(row, publicUrls, now);
      return summary === null ? [] : [summary];
    });
  }

  async function requireGame(slug: string): Promise<PublicGame> {
    const row = await repository.findPublishedBySlug(database, slug);
    const game = row === null ? null : toPublicGame(row, publicUrls, clock.now());
    if (game === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return game;
  }

  return {
    async list({ page, pageSize, sort, category, tag, device }) {
      const { rows, total } = await repository.findPage(database, { category, tag, device }, sort, {
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      return {
        data: summariesOf(rows),
        meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      };
    },

    getBySlug: requireGame,

    async getPlay(slug) {
      const row = await repository.findPublishedBySlug(database, slug);
      const play = row === null ? null : toGamePlay(row);
      if (play === null) {
        throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
      }
      return play;
    },

    async listRelated(slug, limit) {
      await requireGame(slug);
      return summariesOf(await repository.findRelated(database, slug, limit));
    },

    async summariesByIds(ids) {
      return summariesOf(await repository.findSummariesByIds(database, ids));
    },

    async summariesById(ids) {
      const now = clock.now();
      const result = new Map<string, PublicGameSummary>();
      for (const row of await repository.findSummariesByIds(database, ids)) {
        const summary = toPublicGameSummary(row, publicUrls, now);
        if (summary !== null) {
          result.set(row.id, summary);
        }
      }
      return result;
    },
  };
}
