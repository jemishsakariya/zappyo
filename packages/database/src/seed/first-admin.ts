/**
 * Seeds the first Super Admin (kyp/backend/database-design.md section 15). No password is ever stored in
 * code: the admin gets a one-time invite link (72 hours) and sets their own password, then enrols two-factor.
 *
 * Running it again while the admin has not accepted the invite replaces the old invite with a new one.
 * Once the admin has a password, it changes nothing.
 */
import { createHash, randomBytes } from 'node:crypto';

import { SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

const INVITE_LIFETIME_MS = 72 * 60 * 60 * 1000;

export interface FirstAdminOptions {
  email: string;
  /** Origin of the admin panel, for example `http://localhost:3001`. The invite link points there. */
  adminOrigin: string;
  now?: Date;
}

export type FirstAdminResult =
  | { status: 'invited'; email: string; inviteUrl: string; expiresAt: Date }
  | { status: 'already-active'; email: string };

/**
 * The invite token is hashed exactly as the API hashes tokens (SHA-256, hex), so the API's reset endpoint
 * can find it (apps/api/src/common/crypto/tokens.ts).
 */
function newInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: createHash('sha256').update(token).digest('hex') };
}

export async function seedFirstAdmin(
  database: DatabaseClient,
  { email, adminOrigin, now = new Date() }: FirstAdminOptions,
): Promise<FirstAdminResult> {
  const normalizedEmail = email.trim().toLowerCase();
  return runInTransaction(database, async (transaction) => {
    const superAdminRole = await transaction.role.findUnique({
      where: { key: SUPER_ADMIN_ROLE_KEY },
    });
    if (superAdminRole === null) {
      throw new Error('Seed the roles before the first admin (seedPermissionsAndRoles).');
    }

    const admin =
      (await transaction.adminUser.findFirst({
        where: { email: normalizedEmail, deletedAt: null },
      })) ??
      (await transaction.adminUser.create({
        data: { email: normalizedEmail, displayName: 'Super Admin' },
      }));
    await transaction.adminUserRole.createMany({
      data: [{ adminUserId: admin.id, roleId: superAdminRole.id }],
      skipDuplicates: true,
    });

    if (admin.passwordHash !== null) {
      return { status: 'already-active', email: normalizedEmail };
    }

    // Only one invite is open at a time: older unused ones are removed.
    await transaction.adminAuthToken.deleteMany({
      where: { adminUserId: admin.id, purpose: 'INVITE', usedAt: null },
    });
    const { token, tokenHash } = newInviteToken();
    const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
    await transaction.adminAuthToken.create({
      data: { adminUserId: admin.id, purpose: 'INVITE', tokenHash, expiresAt },
    });

    const inviteUrl = new URL('/reset-password', adminOrigin);
    inviteUrl.searchParams.set('token', token);
    return {
      status: 'invited',
      email: normalizedEmail,
      inviteUrl: inviteUrl.toString(),
      expiresAt,
    };
  });
}
