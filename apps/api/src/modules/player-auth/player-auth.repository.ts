/**
 * Database queries for player accounts and their emailed tokens (verify email, reset password).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

export type PlayerTokenPurpose = 'EMAIL_VERIFY' | 'PASSWORD_RESET';

export interface PlayerForLogin {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  isActive: boolean;
  /** As stored; read it with `playerPreferencesOf`. */
  preferences: unknown;
}

export interface PlayerAuthRepository {
  /** The account using this email, unless it was deleted. */
  findByEmail(email: string): Promise<PlayerForLogin | null>;
  findById(playerUserId: string): Promise<PlayerForLogin | null>;
  create(
    transaction: Transaction,
    player: { email: string; passwordHash: string; displayName: string },
  ): Promise<{ id: string }>;
  /** A new token for this purpose; older unused ones of the same purpose stop working. */
  replaceToken(
    transaction: Transaction,
    token: {
      playerUserId: string;
      purpose: PlayerTokenPurpose;
      tokenHash: string;
      expiresAt: Date;
    },
  ): Promise<{ id: string }>;
  /** An unused, unexpired token of an active account. */
  findUsableToken(
    tokenHash: string,
    purpose: PlayerTokenPurpose,
    now: Date,
  ): Promise<{ id: string; playerUserId: string } | null>;
  /** Mark a token used. Returns `false` when another request used it first (or it expired). */
  useToken(transaction: Transaction, tokenId: string, now: Date): Promise<boolean>;
  markEmailVerified(transaction: Transaction, playerUserId: string, now: Date): Promise<void>;
  /** Save a new password; unused reset links stop working. */
  setPassword(transaction: Transaction, playerUserId: string, passwordHash: string): Promise<void>;
  updatePasswordHash(playerUserId: string, passwordHash: string): Promise<void>;
  recordLogin(playerUserId: string, now: Date): Promise<void>;
}

const PLAYER_FIELDS = {
  id: true,
  email: true,
  displayName: true,
  passwordHash: true,
  emailVerifiedAt: true,
  isActive: true,
  preferences: true,
} as const;

export function createPlayerAuthRepository(database: DatabaseClient): PlayerAuthRepository {
  return {
    async findByEmail(email) {
      return database.playerUser.findFirst({
        where: { email, deletedAt: null },
        select: PLAYER_FIELDS,
      });
    },

    async findById(playerUserId) {
      return database.playerUser.findFirst({
        where: { id: playerUserId, deletedAt: null },
        select: PLAYER_FIELDS,
      });
    },

    async create(transaction, player) {
      return transaction.playerUser.create({ data: player, select: { id: true } });
    },

    async replaceToken(transaction, { playerUserId, purpose, tokenHash, expiresAt }) {
      await transaction.playerAuthToken.deleteMany({
        where: { playerUserId, purpose, usedAt: null },
      });
      return transaction.playerAuthToken.create({
        data: { playerUserId, purpose, tokenHash, expiresAt },
        select: { id: true },
      });
    },

    async findUsableToken(tokenHash, purpose, now) {
      return database.playerAuthToken.findFirst({
        where: {
          tokenHash,
          purpose,
          usedAt: null,
          expiresAt: { gt: now },
          playerUser: { isActive: true, deletedAt: null },
        },
        select: { id: true, playerUserId: true },
      });
    },

    async useToken(transaction, tokenId, now) {
      const { count } = await transaction.playerAuthToken.updateMany({
        where: { id: tokenId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      return count === 1;
    },

    async markEmailVerified(transaction, playerUserId, now) {
      await transaction.playerUser.updateMany({
        where: { id: playerUserId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
    },

    async setPassword(transaction, playerUserId, passwordHash) {
      await transaction.playerUser.update({ where: { id: playerUserId }, data: { passwordHash } });
      await transaction.playerAuthToken.deleteMany({
        where: { playerUserId, purpose: 'PASSWORD_RESET', usedAt: null },
      });
    },

    async updatePasswordHash(playerUserId, passwordHash) {
      await database.playerUser.update({ where: { id: playerUserId }, data: { passwordHash } });
    },

    async recordLogin(playerUserId, now) {
      await database.playerUser.update({ where: { id: playerUserId }, data: { lastLoginAt: now } });
    },
  };
}
