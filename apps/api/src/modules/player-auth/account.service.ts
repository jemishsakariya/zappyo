/**
 * The player's own account (kyp/backend/api-design.md, player-auth; decision BE-0024): change the display
 * name and preferences, or delete the account with all of its data.
 */
import {
  playerPreferencesOf,
  PlayerPreferencesSchema,
  type Player,
  type UpdatePlayerAccountBody,
} from '@zappyo/validation';

import type { PlayerSessionContext } from '../../common/auth/player-session.js';
import { verifyPassword } from '../../common/crypto/index.js';
import { UnauthenticatedError } from '../../common/errors/index.js';
import type { AccountRepository, AccountRow } from './account.repository.js';
import type { PlayerAuthRepository } from './player-auth.repository.js';
import type { PlayerSessionService } from './player-sessions.service.js';

export interface AccountService {
  /** Saves the changes and answers the player as the website sees them. */
  update(session: PlayerSessionContext, body: UpdatePlayerAccountBody): Promise<Player>;
  /** Checks the password, ends every session and deletes the account. */
  delete(session: PlayerSessionContext, password: string): Promise<void>;
}

export interface AccountServiceDependencies {
  repository: AccountRepository;
  players: Pick<PlayerAuthRepository, 'findById'>;
  sessions: Pick<PlayerSessionService, 'endAllOf' | 'refreshAllOf'>;
}

function toPlayer(row: AccountRow): Player {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    isEmailVerified: row.emailVerifiedAt !== null,
    preferences: playerPreferencesOf(row.preferences),
  };
}

const LOG_IN_AGAIN = 'Please log in again.';

export function createAccountService({
  repository,
  players,
  sessions,
}: AccountServiceDependencies): AccountService {
  return {
    async update(session, { displayName, preferences }) {
      const player = await players.findById(session.playerUserId);
      if (player === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', LOG_IN_AGAIN);
      }
      const updated = await repository.update(player.id, {
        ...(displayName === undefined ? {} : { displayName }),
        ...(preferences === undefined
          ? {}
          : {
              preferences: PlayerPreferencesSchema.parse({
                ...playerPreferencesOf(player.preferences),
                ...preferences,
              }),
            }),
      });
      if (updated === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', LOG_IN_AGAIN);
      }
      // Open sessions keep a copy of the name and preferences: they reload it on their next request.
      await sessions.refreshAllOf(player.id);
      return toPlayer(updated);
    },

    async delete(session, password) {
      const player = await players.findById(session.playerUserId);
      if (player === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', LOG_IN_AGAIN);
      }
      const check = await verifyPassword(player.passwordHash, password);
      if (!check.valid) {
        throw new UnauthenticatedError('INVALID_CREDENTIALS', 'Your password is not right.');
      }
      // Ended first, so their Redis copies go too; the rows themselves go with the account.
      await sessions.endAllOf(player.id);
      await repository.delete(player.id);
    },
  };
}
