/**
 * The public game service (decisions BE-0011 and BE-0013): what the public may see of games. A game that is
 * not public answers `404`, whatever the reason, so nothing hidden can be told apart from nothing at all.
 *
 * The first page of each unfiltered list is kept in Redis for 5 minutes (`CACHED_READS.gameLists`, BE-0019);
 * every change tagged `games` makes it stale.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  PaginationMetaSchema,
  PublicGameSummarySchema,
  type GamePlay,
  type ListPublicGamesQuery,
  type PaginationMeta,
  type PublicGame,
  type PublicGameSummary,
  type RuntimeConfig,
} from '@zappyo/validation';
import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { NotFoundError } from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicFaqs } from '../faqs/index.js';
import { gameSubject, type SeoResolver } from '../seo/index.js';
import {
  shareImageUrlOf,
  toGamePlay,
  toPublicGame,
  toPublicGameSummary,
} from './games.public-mapper.js';
import type {
  PublicGameRow,
  PublicGameSummaryRow,
  PublicGamesRepository,
} from './games.public-repository.js';

const NOT_FOUND_MESSAGE = 'This game does not exist.';

export interface PublicGamesDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  clock: Clock;
  repository: PublicGamesRepository;
  cache: Pick<Cache, 'getOrLoad'>;
  /** The fewest votes a shown rating needs (settings group `player`, decision BE-0022). */
  readRatingMinimum: () => Promise<number>;
  /** How a game without its own runtime configuration plays (settings group `games`, P7-BE-10). */
  readRuntimeDefaults: () => Promise<RuntimeConfig>;
  /** Gives the game page its `seo` block (P4-BE-02). */
  seo: Pick<SeoResolver, 'forItem'>;
  /** Gives the game page its FAQ groups (P4-BE-10). */
  faqs: Pick<PublicFaqs, 'forGame'>;
}

const GamePageSchema = z.object({
  data: z.array(PublicGameSummarySchema),
  meta: PaginationMetaSchema,
});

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
  /**
   * The tiles of the games a browser keeps by slug, in the order given, each once; a game that is not public
   * (or no longer exists) is left out, which is how it leaves the visitor's lists.
   */
  lookup(slugs: readonly string[]): Promise<PublicGameSummary[]>;
  /** The tiles of these games by id (the homepage places them); a game that is not public is left out. */
  summariesById(ids: readonly string[]): Promise<Map<string, PublicGameSummary>>;
}

export function createPublicGamesService({
  database,
  publicUrls,
  clock,
  repository,
  cache,
  readRatingMinimum,
  readRuntimeDefaults,
  seo,
  faqs,
}: PublicGamesDependencies): PublicGamesService {
  async function summariesOf(rows: readonly PublicGameSummaryRow[]): Promise<PublicGameSummary[]> {
    const now = clock.now();
    const ratingMinimum = await readRatingMinimum();
    return rows.flatMap((row) => {
      const summary = toPublicGameSummary(row, publicUrls, now, ratingMinimum);
      return summary === null ? [] : [summary];
    });
  }

  async function requireGame(slug: string): Promise<{ row: PublicGameRow; game: PublicGame }> {
    const row = await repository.findPublishedBySlug(database, slug);
    const game =
      row === null
        ? null
        : toPublicGame(
            row,
            publicUrls,
            clock.now(),
            await readRatingMinimum(),
            await readRuntimeDefaults(),
          );
    if (row === null || game === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return { row, game };
  }

  async function loadPage({
    page,
    pageSize,
    sort,
    category,
    tag,
    device,
  }: ListPublicGamesQuery): Promise<{ data: PublicGameSummary[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findPage(database, { category, tag, device }, sort, {
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return {
      data: await summariesOf(rows),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  return {
    async list(query) {
      const { page, sort, category, tag, device } = query;
      const isFirstUnfilteredPage =
        page === 1 && category === undefined && tag === undefined && device === undefined;
      if (!isFirstUnfilteredPage) {
        return loadPage(query);
      }
      const { name, group, ttlSeconds } = CACHED_READS.gameLists;
      return cache.getOrLoad(
        `${name}:${sort}:${query.pageSize}`,
        { ttlSeconds, group, schema: GamePageSchema },
        () => loadPage(query),
      );
    },

    async getBySlug(slug) {
      const { row, game } = await requireGame(slug);
      const subject = gameSubject({ ...row, imageUrl: shareImageUrlOf(row, publicUrls) });
      const [seoBlock, faqGroups] = await Promise.all([
        seo.forItem({ entityType: 'GAME', entityId: row.id }, subject),
        faqs.forGame(row.id),
      ]);
      return { ...game, seo: seoBlock, faqs: faqGroups };
    },

    async getPlay(slug) {
      const row = await repository.findPublishedBySlug(database, slug);
      const play = row === null ? null : toGamePlay(row, await readRuntimeDefaults());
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

    async lookup(slugs) {
      return summariesOf(await repository.findSummariesBySlugs(database, [...new Set(slugs)]));
    },

    async summariesById(ids) {
      const now = clock.now();
      const ratingMinimum = await readRatingMinimum();
      const result = new Map<string, PublicGameSummary>();
      for (const row of await repository.findSummariesByIds(database, ids)) {
        const summary = toPublicGameSummary(row, publicUrls, now, ratingMinimum);
        if (summary !== null) {
          result.set(row.id, summary);
        }
      }
      return result;
    },
  };
}
