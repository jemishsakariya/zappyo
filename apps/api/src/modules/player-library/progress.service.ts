/**
 * Saved progress (kyp/backend/api-design.md, player-library; decision BE-0023): one save per player and
 * game, for public games with the SDK's `PROGRESS` capability, no bigger than the `progressMaxBytes` setting.
 */
import { progressSizeOf, SavedProgressSchema, type SavedProgress } from '@zappyo/validation';

import type { JsonValue } from '../../common/audit/index.js';
import {
  BusinessRuleError,
  NotFoundError,
  PayloadTooLargeError,
} from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import type { ProgressRepository, SavedProgressRow } from './progress.repository.js';

const NO_SAVE: SavedProgress = { data: null, savedAt: null };

export interface ProgressService {
  /** The player's save for this game, or two nulls when there is none. */
  load(playerUserId: string, slug: string): Promise<SavedProgress>;
  /** Replaces the save; `null` clears it. */
  save(playerUserId: string, slug: string, data: JsonValue): Promise<SavedProgress>;
}

export interface ProgressServiceDependencies {
  repository: ProgressRepository;
  clock: Clock;
  /** The largest save in bytes (settings group `player`, `progressMaxBytes`). */
  readProgressLimit: () => Promise<number>;
}

export function createProgressService({
  repository,
  clock,
  readProgressLimit,
}: ProgressServiceDependencies): ProgressService {
  /** The id of a public game that may save progress: `404` for any other game, `422` without the capability. */
  async function requireProgressGame(slug: string): Promise<string> {
    const game = await repository.findPublicGame(slug);
    if (game === null) {
      throw new NotFoundError('NOT_FOUND', 'This game does not exist.');
    }
    if (!game.sdkCapabilities.includes('PROGRESS')) {
      throw new BusinessRuleError('PROGRESS_NOT_SUPPORTED', 'This game does not save progress.');
    }
    return game.id;
  }

  function answer(row: SavedProgressRow | null): SavedProgress {
    if (row === null) {
      return NO_SAVE;
    }
    return SavedProgressSchema.parse({ data: row.data, savedAt: row.savedAt.toISOString() });
  }

  return {
    async load(playerUserId, slug) {
      const gameId = await requireProgressGame(slug);
      return answer(await repository.find(playerUserId, gameId));
    },

    async save(playerUserId, slug, data) {
      const gameId = await requireProgressGame(slug);
      if (data === null) {
        await repository.clear(playerUserId, gameId);
        return NO_SAVE;
      }
      const sizeBytes = progressSizeOf(data);
      const limit = await readProgressLimit();
      if (sizeBytes > limit) {
        throw new PayloadTooLargeError(
          'PAYLOAD_TOO_LARGE',
          `Saved progress is limited to ${limit} bytes.`,
        );
      }
      return answer(await repository.save(playerUserId, gameId, data, sizeBytes, clock.now()));
    },
  };
}
