/**
 * Database queries for forgotten, reset and changed passwords (kyp/backend/auth-and-permissions.md
 * section 9). Writes take the transaction so the change and its audit entry are saved together.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

export interface AdminForPasswordReset {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string | null;
  isActive: boolean;
}

export interface UsableToken {
  id: string;
  purpose: 'INVITE' | 'PASSWORD_RESET';
  adminUserId: string;
  displayName: string;
}

export interface PasswordState {
  passwordHash: string | null;
  lockedUntil: Date | null;
}

export interface PasswordRepository {
  /** The account for a (lowercase) email, if it exists and is not deleted. */
  findAdminByEmail(email: string): Promise<AdminForPasswordReset | null>;
  /** Remove the admin's unused reset tokens and store a new one. Returns the new token's id. */
  replaceResetToken(
    transaction: Transaction,
    token: { adminUserId: string; tokenHash: string; expiresAt: Date },
  ): Promise<{ id: string }>;
  /** An unused, unexpired reset or invite token of an active, not deleted account. */
  findUsableToken(tokenHash: string, now: Date): Promise<UsableToken | null>;
  /** Mark the token used, if it still is unused and unexpired. `false` when another request used it first. */
  useToken(transaction: Transaction, tokenId: string, now: Date): Promise<boolean>;
  /**
   * Save a new password, clear the lockout, and remove every other unused reset and invite token: a new
   * password makes older links useless.
   */
  setPassword(
    transaction: Transaction,
    adminUserId: string,
    change: { passwordHash: string; now: Date },
  ): Promise<void>;
  findPasswordState(adminUserId: string): Promise<PasswordState | null>;
}

export function createPasswordRepository(database: DatabaseClient): PasswordRepository {
  return {
    async findAdminByEmail(email) {
      return database.adminUser.findFirst({
        where: { email, deletedAt: null },
        select: { id: true, email: true, displayName: true, passwordHash: true, isActive: true },
      });
    },

    async replaceResetToken(transaction, { adminUserId, tokenHash, expiresAt }) {
      await transaction.adminAuthToken.deleteMany({
        where: { adminUserId, purpose: 'PASSWORD_RESET', usedAt: null },
      });
      return transaction.adminAuthToken.create({
        data: { adminUserId, purpose: 'PASSWORD_RESET', tokenHash, expiresAt },
        select: { id: true },
      });
    },

    async findUsableToken(tokenHash, now) {
      const token = await database.adminAuthToken.findFirst({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
          adminUser: { isActive: true, deletedAt: null },
        },
        select: {
          id: true,
          purpose: true,
          adminUserId: true,
          adminUser: { select: { displayName: true } },
        },
      });
      if (token === null) {
        return null;
      }
      return {
        id: token.id,
        purpose: token.purpose,
        adminUserId: token.adminUserId,
        displayName: token.adminUser.displayName,
      };
    },

    async useToken(transaction, tokenId, now) {
      const { count } = await transaction.adminAuthToken.updateMany({
        where: { id: tokenId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      return count === 1;
    },

    async setPassword(transaction, adminUserId, { passwordHash, now }) {
      await transaction.adminUser.update({
        where: { id: adminUserId },
        data: {
          passwordHash,
          failedLoginCount: 0,
          lockCount: 0,
          lockedUntil: null,
          updatedAt: now,
        },
      });
      await transaction.adminAuthToken.deleteMany({ where: { adminUserId, usedAt: null } });
    },

    async findPasswordState(adminUserId) {
      return database.adminUser.findUnique({
        where: { id: adminUserId },
        select: { passwordHash: true, lockedUntil: true },
      });
    },
  };
}
