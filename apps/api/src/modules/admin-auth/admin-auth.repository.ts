/**
 * Database queries for signing in. The only file of the admin-auth service code that uses Prisma.
 */
import type { DatabaseClient } from '@zappyo/database';

export interface AdminForLogin {
  id: string;
  passwordHash: string | null;
  isActive: boolean;
  totpEnrolledAt: Date | null;
}

export interface AdminAuthRepository {
  /** The account for a (lowercase) email, if it exists and is not deleted. */
  findAdminForLogin(email: string): Promise<AdminForLogin | null>;
  updatePasswordHash(adminUserId: string, passwordHash: string): Promise<void>;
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
  };
}
