/**
 * Test-data factory for player accounts (kyp/backend/testing.md section 2). By default the player is
 * active, has confirmed the email and uses the password `TEST_PLAYER_PASSWORD`.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseClient } from '@zappyo/database';

import { hashPassword } from '#src/common/crypto/index.js';

export const TEST_PLAYER_PASSWORD = 'player password 123';

export interface CreatePlayerUserOptions {
  email?: string;
  displayName?: string;
  password?: string;
  isActive?: boolean;
  isEmailVerified?: boolean;
}

export interface CreatedPlayerUser {
  id: string;
  email: string;
  password: string;
  displayName: string;
}

/** Hashing is slow on purpose; players with the same password share one hash. */
const hashCache = new Map<string, Promise<string>>();
function cachedHash(password: string): Promise<string> {
  const cached = hashCache.get(password) ?? hashPassword(password);
  hashCache.set(password, cached);
  return cached;
}

export async function createPlayerUser(
  database: DatabaseClient,
  {
    email = `player-${randomUUID().slice(0, 8)}@example.com`,
    displayName = 'Test Player',
    password = TEST_PLAYER_PASSWORD,
    isActive = true,
    isEmailVerified = true,
  }: CreatePlayerUserOptions = {},
): Promise<CreatedPlayerUser> {
  const normalizedEmail = email.toLowerCase();
  const player = await database.playerUser.create({
    data: {
      email: normalizedEmail,
      displayName,
      passwordHash: await cachedHash(password),
      isActive,
      emailVerifiedAt: isEmailVerified ? new Date() : null,
    },
    select: { id: true },
  });
  return { id: player.id, email: normalizedEmail, password, displayName };
}
