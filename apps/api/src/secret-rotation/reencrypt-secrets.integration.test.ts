/**
 * P8-BE-04: rotating `ENCRYPTION_KEY`. Values encrypted with the old key still decrypt while it is listed in
 * `ENCRYPTION_KEYS_PREVIOUS`; the script moves every one to the new key, idempotently and without touching
 * `updated_at`; after it the old key can go. A value it cannot read stops it before any write.
 */
import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createSecretBox,
  createTotpSecret,
  generateTotpCode,
  type SecretBox,
} from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock, type ManualClock } from '#src/common/time/clock.js';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN_HEADER,
  adminWriteHeaders,
} from '#test/helpers/admin-requests.js';
import { buildTestApp, TEST_ENCRYPTION_KEY } from '#test/helpers/build-test-app.js';
import { createAdminUser, TEST_ADMIN_PASSWORD } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { ENCRYPTED_COLUMNS, reencryptSecrets, UnreadableSecretError } from './reencrypt-secrets.js';

const database = useTestDatabase();
const redis = useTestRedis();

const OLD_KEY = TEST_ENCRYPTION_KEY;
const NEW_KEY = '9'.repeat(64);
const oldBox = createSecretBox({ version: 1, key: Buffer.from(OLD_KEY, 'hex') });
const rotatingBox = createSecretBox({ version: 2, key: Buffer.from(NEW_KEY, 'hex') }, [
  { version: 1, key: Buffer.from(OLD_KEY, 'hex') },
]);
const newOnlyBox = createSecretBox({ version: 2, key: Buffer.from(NEW_KEY, 'hex') });

const ROTATING_ENV = {
  ENCRYPTION_KEY: NEW_KEY,
  ENCRYPTION_KEY_VERSION: '2',
  ENCRYPTION_KEYS_PREVIOUS: `1:${OLD_KEY}`,
};
const NEW_ONLY_ENV = { ENCRYPTION_KEY: NEW_KEY, ENCRYPTION_KEY_VERSION: '2' };
const LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'admin-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
};

/** Every stored encrypted value, by column and row. */
async function storedValues(): Promise<Map<string, string>> {
  const values = new Map<string, string>();
  for (const column of ENCRYPTED_COLUMNS) {
    for (const { id, value } of await column.read(database.client)) {
      values.set(`${column.name} ${id}`, value);
    }
  }
  return values;
}

function decryptAll(values: Map<string, string>, box: SecretBox): string[] {
  return [...values.values()].map((value) => box.decryptSecret(value));
}

/** One row in every encrypted column, encrypted with the old key. */
async function storeOldKeySecrets(): Promise<{ adminUserId: string; totpSecret: string }> {
  const totpSecret = createTotpSecret();
  const admin = await createAdminUser(database.client, {
    totpSecretEncrypted: oldBox.encryptSecret(totpSecret),
  });
  await database.client.adminUser.update({
    where: { id: admin.id },
    data: { totpPendingSecretEncrypted: oldBox.encryptSecret(createTotpSecret()) },
  });
  const setting = await database.client.siteSetting.findFirstOrThrow({
    orderBy: { groupKey: 'asc' },
  });
  await database.client.siteSetting.update({
    where: { id: setting.id },
    data: { secretValueEncrypted: oldBox.encryptSecret(JSON.stringify({ password: 'smtp-old' })) },
  });
  const provider = await database.client.adProvider.findFirstOrThrow({ orderBy: { key: 'asc' } });
  await database.client.adProvider.update({
    where: { id: provider.id },
    data: { secretConfigEncrypted: oldBox.encryptSecret(JSON.stringify({ token: 'ads-old' })) },
  });
  return { adminUserId: admin.id, totpSecret };
}

/** Signs the admin in with their password and two-factor code; answers the code check's status. */
async function signInWithTotp(
  environment: Record<string, string>,
  email: string,
  totpSecret: string,
  clock: ManualClock,
): Promise<number> {
  const testApp = await buildTestApp({
    database: database.client,
    redis,
    rateLimits: LIMITS,
    clock,
    environment,
  });
  const login = await testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/login',
    headers: ADMIN_ORIGIN_HEADER,
    payload: { email, password: TEST_ADMIN_PASSWORD },
  });
  const token = login.cookies.find((cookie) => cookie.name === ADMIN_COOKIE)?.value ?? '';
  const verified = await testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/auth/totp/verify',
    headers: adminWriteHeaders(token),
    cookies: { [ADMIN_COOKIE]: token },
    payload: { code: generateTotpCode(totpSecret, clock.now()) },
  });
  await testApp.close();
  // The next sign-in needs a code of a later 30-second step (no replay).
  clock.advance(30_000);
  return verified.statusCode;
}

describe('rotating ENCRYPTION_KEY with the re-encryption script', () => {
  it('reads old values during the rotation, moves them all to the new key, and runs again safely', async () => {
    const { adminUserId, totpSecret } = await storeOldKeySecrets();
    const before = await storedValues();
    const plainTexts = decryptAll(before, oldBox);
    expect(before.size).toBeGreaterThanOrEqual(ENCRYPTED_COLUMNS.length);
    const clock = createManualClock(new Date('2026-12-17T10:00:10Z'));
    const { email } = await database.client.adminUser.findUniqueOrThrow({
      where: { id: adminUserId },
    });

    // Mid-rotation: the API has the new key and still reads values made with the old one.
    expect(await signInWithTotp(ROTATING_ENV, email, totpSecret, clock)).toBe(200);
    const admin = await database.client.adminUser.findUniqueOrThrow({ where: { id: adminUserId } });

    const results = await reencryptSecrets(database.client, rotatingBox);
    expect(results.map((result) => result.column)).toEqual(
      ENCRYPTED_COLUMNS.map((column) => column.name),
    );
    expect(results.every((result) => result.reencrypted === result.stored)).toBe(true);
    expect(results.every((result) => result.changedMeanwhile === 0)).toBe(true);

    const after = await storedValues();
    expect([...after.keys()]).toEqual([...before.keys()]);
    expect([...after.values()].every((value) => value.startsWith('2:'))).toBe(true);
    expect(decryptAll(after, newOnlyBox)).toEqual(plainTexts);
    const unchanged = await database.client.adminUser.findUniqueOrThrow({
      where: { id: adminUserId },
    });
    expect(unchanged.updatedAt).toEqual(admin.updatedAt);

    // The old key can go: the API reads everything with the new key alone.
    expect(await signInWithTotp(NEW_ONLY_ENV, email, totpSecret, clock)).toBe(200);

    const again = await reencryptSecrets(database.client, rotatingBox);
    expect(again.every((result) => result.reencrypted === 0)).toBe(true);
    expect(await storedValues()).toEqual(after);
  });

  it('writes nothing when one stored value cannot be decrypted, and names it', async () => {
    await storeOldKeySecrets();
    const unreadable = await createAdminUser(database.client, {
      email: `unreadable-${randomUUID().slice(0, 8)}@example.com`,
      totpSecretEncrypted: createSecretBox({ version: 9, key: Buffer.alloc(32, 7) }).encryptSecret(
        'lost key',
      ),
    });
    const before = await storedValues();

    await expect(reencryptSecrets(database.client, rotatingBox)).rejects.toThrow(
      UnreadableSecretError,
    );
    await expect(reencryptSecrets(database.client, rotatingBox)).rejects.toThrow(unreadable.id);
    expect(await storedValues()).toEqual(before);
  });
});
