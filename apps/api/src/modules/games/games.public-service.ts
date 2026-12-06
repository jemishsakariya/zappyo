/**
 * The public game service (decision BE-0011): what the public may see of one game. Phase 3 (P3-BE-02) adds
 * the list and related games.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { PublicGame } from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { toPublicGame } from './games.public-mapper.js';
import type { PublicGamesRepository } from './games.public-repository.js';

const NOT_FOUND_MESSAGE = 'This game does not exist.';

export interface PublicGamesDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  repository: PublicGamesRepository;
}

export interface PublicGamesService {
  /** A published game with something to play; `404` for anything else, so nothing hidden can be told apart. */
  getBySlug(slug: string): Promise<PublicGame>;
}

export function createPublicGamesService({
  database,
  publicUrls,
  repository,
}: PublicGamesDependencies): PublicGamesService {
  return {
    async getBySlug(slug) {
      const row = await repository.findPublishedBySlug(database, slug);
      const game = row === null ? null : toPublicGame(row, publicUrls);
      if (game === null) {
        throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
      }
      return game;
    },
  };
}
