/**
 * Database queries for signing in and two-factor. The only file of the admin-auth service code that uses
 * Prisma (sessions have their own repository).
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';

export interface AdminForLogin {
  id: string;
  passwordHash: string | null;
  isActive: boolean;
  totpEnrolledAt: Date | null;
}

export interface AdminTotpState {
  email: string;
  passwordHash: string | null;
  totpSecretEncrypted: string | null;
  totpPendingSecretEncrypted: string | null;
}

export interface AdminAuthRepository {
  /** The account for a (lowercase) email, if it exists and is not deleted. */
  findAdminForLogin(email: string): Promise<AdminForLogin | null>;
  updatePasswordHash(adminUserId: string, passwordHash: string): Promise<void>;
  findTotpState(adminUserId: string): Promise<AdminTotpState | null>;
  setPendingTotpSecret(adminUserId: string, secretEncrypted: string): Promise<void>;
  /**
   * Make the pending secret the real one, remember the step of the confirming code and replace the
   * recovery codes, in one transaction.
   */
  confirmTotpEnrolment(
    adminUserId: string,
    enrolment: {
      secretEncrypted: string;
      step: number;
      now: Date;
      recoveryCodeHashes: readonly string[];
    },
  ): Promise<void>;
  /** Accept a code's step only if it is later than the last accepted one. Safe against two requests at once. */
  claimTotpStep(adminUserId: string, step: number): Promise<boolean>;
  /** Mark an unused recovery code as used. `false` when there is no such unused code. */
  useRecoveryCode(adminUserId: string, codeHash: string, now: Date): Promise<boolean>;
  replaceRecoveryCodes(adminUserId: string, codeHashes: readonly string[]): Promise<void>;
  recordLogin(adminUserId: string, now: Date): Promise<void>;
}

export function createAdminAuthRepository(database: DatabaseClient): AdminAuthRepository {
  return {
    async findAdminForLogin(email) {
      return database.adminUser.findFirst({
        where: { email, deletedAt: null },
        select: { id: true, passwordHash: true, isActive: true, totpEnrolledAt: true },
      });
    },

    async updatePasswordHash(adminUserId, passwordHash) {
      await database.adminUser.update({ where: { id: adminUserId }, data: { passwordHash } });
    },

    async findTotpState(adminUserId) {
      return database.adminUser.findUnique({
        where: { id: adminUserId },
        select: {
          email: true,
          passwordHash: true,
          totpSecretEncrypted: true,
          totpPendingSecretEncrypted: true,
        },
      });
    },

    async setPendingTotpSecret(adminUserId, secretEncrypted) {
      await database.adminUser.update({
        where: { id: adminUserId },
        data: { totpPendingSecretEncrypted: secretEncrypted },
      });
    },

    async confirmTotpEnrolment(adminUserId, { secretEncrypted, step, now, recoveryCodeHashes }) {
      await runInTransaction(database, async (transaction) => {
        await transaction.adminUser.update({
          where: { id: adminUserId },
          data: {
            totpSecretEncrypted: secretEncrypted,
            totpPendingSecretEncrypted: null,
            totpEnrolledAt: now,
            totpLastUsedStep: step,
          },
        });
        await transaction.adminRecoveryCode.deleteMany({ where: { adminUserId } });
        await transaction.adminRecoveryCode.createMany({
          data: recoveryCodeHashes.map((codeHash) => ({ adminUserId, codeHash })),
        });
      });
    },

    async claimTotpStep(adminUserId, step) {
      const { count } = await database.adminUser.updateMany({
        where: {
          id: adminUserId,
          OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: step } }],
        },
        data: { totpLastUsedStep: step },
      });
      return count === 1;
    },

    async useRecoveryCode(adminUserId, codeHash, now) {
      const { count } = await database.adminRecoveryCode.updateMany({
        where: { adminUserId, codeHash, usedAt: null },
        data: { usedAt: now },
      });
      return count === 1;
    },

    async replaceRecoveryCodes(adminUserId, codeHashes) {
      await runInTransaction(database, async (transaction) => {
        await transaction.adminRecoveryCode.deleteMany({ where: { adminUserId } });
        await transaction.adminRecoveryCode.createMany({
          data: codeHashes.map((codeHash) => ({ adminUserId, codeHash })),
        });
      });
    },

    async recordLogin(adminUserId, now) {
      await database.adminUser.update({ where: { id: adminUserId }, data: { lastLoginAt: now } });
    },
  };
}
