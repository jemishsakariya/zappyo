/**
 * Database queries for signing in and two-factor. The only file of the admin-auth service code that uses
 * Prisma (sessions have their own repository).
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';

export interface AdminForLogin {
  id: string;
  passwordHash: string | null;
  isActive: boolean;
  totpEnrolledAt: Date | null;
  lockedUntil: Date | null;
}

export interface AdminTotpState {
  email: string;
  passwordHash: string | null;
  totpSecretEncrypted: string | null;
  totpPendingSecretEncrypted: string | null;
  /** When two-factor was last set up; `null` while it is off. */
  totpEnrolledAt: Date | null;
  lockedUntil: Date | null;
}

export interface FailedAttemptCount {
  failedLoginCount: number;
  /** Locks so far (before the one this attempt may start). */
  lockCount: number;
}

export interface AdminAuthRepository {
  /** The account for a (lowercase) email, if it exists and is not deleted. */
  findAdminForLogin(email: string): Promise<AdminForLogin | null>;
  /** Change the admin's own name (My account). */
  updateDisplayName(
    transaction: Transaction,
    adminUserId: string,
    displayName: string,
  ): Promise<void>;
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
  /** Turn two-factor off: forget the secret, a pending secret and every recovery code, in one transaction. */
  clearTwoFactor(adminUserId: string): Promise<void>;
  /** Accept a code's step only if it is later than the last accepted one. Safe against two requests at once. */
  claimTotpStep(adminUserId: string, step: number): Promise<boolean>;
  /** Mark an unused recovery code as used. `false` when there is no such unused code. */
  useRecoveryCode(adminUserId: string, codeHash: string, now: Date): Promise<boolean>;
  /** How many recovery codes the admin has not used yet. */
  countUnusedRecoveryCodes(adminUserId: string): Promise<number>;
  replaceRecoveryCodes(adminUserId: string, codeHashes: readonly string[]): Promise<void>;
  /** A full sign-in: remember the time and clear the failure count and lock history. */
  recordLogin(adminUserId: string, now: Date): Promise<void>;
  /** Count one wrong attempt. `null` when the account is locked now (attempts during a lock do not count). */
  addFailedAttempt(adminUserId: string, now: Date): Promise<FailedAttemptCount | null>;
  /**
   * Lock the account if its count reached `maxFailures`, and start the count again. `false` when another
   * request locked it first.
   */
  lockAccount(
    adminUserId: string,
    lock: { maxFailures: number; lockedUntil: Date },
  ): Promise<boolean>;
}

export function createAdminAuthRepository(database: DatabaseClient): AdminAuthRepository {
  return {
    async findAdminForLogin(email) {
      return database.adminUser.findFirst({
        where: { email, deletedAt: null },
        select: {
          id: true,
          passwordHash: true,
          isActive: true,
          totpEnrolledAt: true,
          lockedUntil: true,
        },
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
          totpEnrolledAt: true,
          lockedUntil: true,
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

    async clearTwoFactor(adminUserId) {
      await runInTransaction(database, async (transaction) => {
        await transaction.adminUser.update({
          where: { id: adminUserId },
          data: {
            totpSecretEncrypted: null,
            totpPendingSecretEncrypted: null,
            totpEnrolledAt: null,
            totpLastUsedStep: null,
          },
        });
        await transaction.adminRecoveryCode.deleteMany({ where: { adminUserId } });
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

    countUnusedRecoveryCodes(adminUserId) {
      return database.adminRecoveryCode.count({ where: { adminUserId, usedAt: null } });
    },

    async replaceRecoveryCodes(adminUserId, codeHashes) {
      await runInTransaction(database, async (transaction) => {
        await transaction.adminRecoveryCode.deleteMany({ where: { adminUserId } });
        await transaction.adminRecoveryCode.createMany({
          data: codeHashes.map((codeHash) => ({ adminUserId, codeHash })),
        });
      });
    },

    async updateDisplayName(transaction, adminUserId, displayName) {
      await transaction.adminUser.update({ where: { id: adminUserId }, data: { displayName } });
    },

    async recordLogin(adminUserId, now) {
      await database.adminUser.update({
        where: { id: adminUserId },
        data: { lastLoginAt: now, failedLoginCount: 0, lockCount: 0, lockedUntil: null },
      });
    },

    async addFailedAttempt(adminUserId, now) {
      const [counted] = await database.adminUser.updateManyAndReturn({
        where: { id: adminUserId, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true, lockCount: true },
      });
      return counted ?? null;
    },

    async lockAccount(adminUserId, { maxFailures, lockedUntil }) {
      const { count } = await database.adminUser.updateMany({
        where: { id: adminUserId, failedLoginCount: { gte: maxFailures } },
        data: { failedLoginCount: 0, lockCount: { increment: 1 }, lockedUntil },
      });
      return count === 1;
    },
  };
}
