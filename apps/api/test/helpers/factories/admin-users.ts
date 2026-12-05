/**
 * Test-data factory for admin accounts (kyp/backend/testing.md section 2). By default the admin is active,
 * has the password `TEST_ADMIN_PASSWORD`, no two-factor yet and no roles. Pass `permissions` to give the
 * admin a fresh role holding exactly those, or `roleKeys` to give built-in roles such as `super-admin`.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseClient } from '@zappyo/database';
import type { PermissionKey } from '@zappyo/validation';

import { hashPassword } from '#src/common/crypto/index.js';
import { createRole } from './roles.js';

export const TEST_ADMIN_PASSWORD = 'correct horse battery staple';

export interface CreateAdminUserOptions {
  email?: string;
  displayName?: string;
  /** `null` makes an invited admin who has not set a password yet. */
  password?: string | null;
  isActive?: boolean;
  /** An already encrypted TOTP secret; also marks two-factor as enrolled. */
  totpSecretEncrypted?: string;
  permissions?: readonly PermissionKey[];
  roleKeys?: readonly string[];
}

export interface CreatedAdminUser {
  id: string;
  email: string;
  /** The plain password, for logging in. `null` when the admin has none. */
  password: string | null;
}

/** Hashing is slow on purpose; tests that make many admins with the same password share one hash. */
const hashCache = new Map<string, Promise<string>>();
function cachedHash(password: string): Promise<string> {
  const cached = hashCache.get(password) ?? hashPassword(password);
  hashCache.set(password, cached);
  return cached;
}

export async function createAdminUser(
  database: DatabaseClient,
  {
    email = `admin-${randomUUID().slice(0, 8)}@example.com`,
    displayName = 'Test Admin',
    password = TEST_ADMIN_PASSWORD,
    isActive = true,
    totpSecretEncrypted,
    permissions,
    roleKeys = [],
  }: CreateAdminUserOptions = {},
): Promise<CreatedAdminUser> {
  const normalizedEmail = email.toLowerCase();
  const keys = [...roleKeys];
  if (permissions !== undefined) {
    keys.push((await createRole(database, { permissions })).key);
  }
  const admin = await database.adminUser.create({
    data: {
      email: normalizedEmail,
      displayName,
      passwordHash: password === null ? null : await cachedHash(password),
      isActive,
      ...(totpSecretEncrypted === undefined
        ? {}
        : { totpSecretEncrypted, totpEnrolledAt: new Date() }),
      roles: { create: keys.map((key) => ({ role: { connect: { key } } })) },
    },
    select: { id: true, email: true },
  });
  return { ...admin, password };
}
