/**
 * Secret fields, tested through the service with an extra test group: no Phase 1 group has a secret yet,
 * but the engine must already keep them encrypted and never return them.
 */
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import pino from 'pino';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createAuditLog } from '#src/common/audit/index.js';
import type { AdminSessionContext } from '#src/common/auth/admin-session.js';
import { createCache } from '#src/common/cache/cache.js';
import { createIpHasher, secretBoxFromConfig } from '#src/common/crypto/index.js';
import type { RequestContext } from '#src/common/http/request-context.js';
import { systemClock } from '#src/common/time/clock.js';
import { TEST_ENCRYPTION_KEY, TEST_HASH_KEY } from '#test/helpers/build-test-app.js';
import { createAdminUser } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import {
  createSettingsRepository,
  createSettingsService,
  settingsGroupDefinitions,
  type SettingsService,
} from './index.js';

const database = useTestDatabase();
const redis = useTestRedis();

const MAIL_GROUP = 'test-mail';

// The file shares one database: every test starts with the test group never saved.
beforeEach(async () => {
  await database.client.siteSetting.deleteMany({ where: { groupKey: MAIL_GROUP } });
});
const CONTEXT: RequestContext = { ip: '127.0.0.1', userAgent: 'vitest', requestId: 'req-test' };
const secretBox = secretBoxFromConfig({
  current: { version: 1, keyHex: TEST_ENCRYPTION_KEY },
  previous: [],
});

function serviceWithSecretGroup(): SettingsService {
  const groups = new Map(settingsGroupDefinitions());
  groups.set(MAIL_GROUP, {
    key: MAIL_GROUP,
    schema: z.strictObject({ host: z.string().min(1) }),
    defaults: { host: 'smtp.example.test' },
    secretFields: ['smtpPassword', 'apiKey'],
  });
  return createSettingsService({
    database: database.client,
    repository: createSettingsRepository(),
    groups,
    secretBox,
    audit: createAuditLog({
      database: database.client,
      hashIp: createIpHasher(TEST_HASH_KEY),
    }),
    cache: createCache({
      redis: redis.client,
      keys: redis.keys,
      logger: pino({ level: 'silent' }),
    }),
    cacheInvalidator: { invalidate: () => Promise.resolve() },
    publicUrls: { media: (key) => `https://assets.zappyo.test/${key}` },
    logger: pino({ level: 'silent' }),
    clock: systemClock,
  });
}

async function actor(): Promise<AdminSessionContext> {
  const admin = await createAdminUser(database.client);
  return {
    sessionId: '0190f0f0-0000-7000-8000-000000000001',
    adminUserId: admin.id,
    email: admin.email,
    displayName: 'Test admin',
    state: 'ACTIVE',
    roles: [],
    permissions: ['settings.manage'],
    csrfTokenHash: 'unused',
    expiresAt: new Date(Date.now() + 60_000),
  };
}

async function storedSecrets(): Promise<unknown> {
  const row = await database.client.siteSetting.findUniqueOrThrow({
    where: { groupKey: MAIL_GROUP },
  });
  return row.secretValueEncrypted === null
    ? null
    : JSON.parse(secretBox.decryptSecret(row.secretValueEncrypted));
}

describe('secret settings', () => {
  it('stores secrets encrypted, returns only isSet, and keeps, replaces or clears them', async () => {
    const service = serviceWithSecretGroup();
    const admin = await actor();

    const unsaved = await service.getGroup(MAIL_GROUP);
    expect(unsaved.secrets).toEqual({ smtpPassword: { isSet: false }, apiKey: { isSet: false } });

    const first = await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { smtpPassword: 'pa55-word' },
        updatedAt: null,
      },
      CONTEXT,
    );
    expect(first.secrets).toEqual({ smtpPassword: { isSet: true }, apiKey: { isSet: false } });
    expect(JSON.stringify(first)).not.toContain('pa55-word');
    const row = await database.client.siteSetting.findUniqueOrThrow({
      where: { groupKey: MAIL_GROUP },
    });
    expect(row.secretValueEncrypted).not.toContain('pa55-word');
    expect(JSON.stringify(row.value)).not.toContain('pa55-word');
    expect(await storedSecrets()).toEqual({ smtpPassword: 'pa55-word' });

    // A missing name keeps the secret; a string sets one.
    const second = await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { apiKey: 'key-1' },
        updatedAt: first.updatedAt,
      },
      CONTEXT,
    );
    expect(await storedSecrets()).toEqual({ smtpPassword: 'pa55-word', apiKey: 'key-1' });

    // null clears one; clearing every secret empties the column.
    const third = await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { apiKey: null },
        updatedAt: second.updatedAt,
      },
      CONTEXT,
    );
    expect(third.secrets).toEqual({ smtpPassword: { isSet: true }, apiKey: { isSet: false } });
    await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { smtpPassword: null },
        updatedAt: third.updatedAt,
      },
      CONTEXT,
    );
    expect(await storedSecrets()).toBeNull();

    const listed = await service.listGroups();
    expect(listed.map((group) => group.group)).toContain(MAIL_GROUP);
  });

  it('records only the names of changed secrets in the audit log', async () => {
    const service = serviceWithSecretGroup();
    const admin = await actor();
    await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { smtpPassword: 'pa55-word' },
        updatedAt: null,
      },
      CONTEXT,
    );

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'settings.updated', entityId: MAIL_GROUP, adminUserId: admin.adminUserId },
    });
    expect(JSON.stringify(entry.details)).not.toContain('pa55-word');
    expect(entry.details).toMatchObject({ encryptedFieldsChanged: ['smtpPassword'] });
  });

  it('never puts a group with secrets into the public settings', async () => {
    const service = serviceWithSecretGroup();
    const admin = await actor();
    await service.saveGroup(
      admin,
      MAIL_GROUP,
      {
        values: { host: 'smtp.mail.test' },
        secrets: { smtpPassword: 'pa55-word' },
        updatedAt: null,
      },
      CONTEXT,
    );
    const publicSettings = await service.publicSettings();
    expect(JSON.stringify(publicSettings)).not.toMatch(/pa55-word|smtp/);
    expect(publicSettings.siteName).toBe(SETTINGS_DEFAULTS.general.siteName);
  });
});
