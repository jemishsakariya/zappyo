/**
 * Database queries for saved progress (decision BE-0023): one row per player and game, the last save wins.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { JsonValue } from '../../common/audit/index.js';
import { PUBLIC_GAME_WHERE } from '../../common/catalogue/public-games.js';

/** A save as it is stored: any JSON but `null`, which clears the save instead. */
export type StoredProgress = Exclude<JsonValue, null>;

export interface SavedProgressRow {
  /** Checked by the service before it answers. */
  data: unknown;
  savedAt: Date;
}

export interface ProgressGame {
  id: string;
  /** The SDK features the game may use (`PROGRESS` among them, or not). */
  sdkCapabilities: readonly string[];
}

export interface ProgressRepository {
  /** A public game by slug with its SDK capabilities, or `null`. */
  findPublicGame(slug: string): Promise<ProgressGame | null>;
  find(playerUserId: string, gameId: string): Promise<SavedProgressRow | null>;
  save(
    playerUserId: string,
    gameId: string,
    data: StoredProgress,
    sizeBytes: number,
    now: Date,
  ): Promise<SavedProgressRow>;
  /** Removes the save, if there is one. */
  clear(playerUserId: string, gameId: string): Promise<void>;
}

export function createProgressRepository(database: DatabaseClient): ProgressRepository {
  return {
    async findPublicGame(slug) {
      const game = await database.game.findFirst({
        where: { AND: [PUBLIC_GAME_WHERE, { slug }] },
        select: { id: true, runtimeConfig: { select: { sdkCapabilities: true } } },
      });
      return game === null
        ? null
        : { id: game.id, sdkCapabilities: game.runtimeConfig?.sdkCapabilities ?? [] };
    },

    async find(playerUserId, gameId) {
      return database.gameProgress.findUnique({
        where: { playerUserId_gameId: { playerUserId, gameId } },
        select: { data: true, savedAt: true },
      });
    },

    async save(playerUserId, gameId, data, sizeBytes, now) {
      return database.gameProgress.upsert({
        where: { playerUserId_gameId: { playerUserId, gameId } },
        create: { playerUserId, gameId, data, sizeBytes, savedAt: now },
        update: { data, sizeBytes, savedAt: now },
        select: { data: true, savedAt: true },
      });
    },

    async clear(playerUserId, gameId) {
      await database.gameProgress.deleteMany({ where: { playerUserId, gameId } });
    },
  };
}
