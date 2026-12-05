import { runInTransaction } from '@zappyo/database';
import { describe, expect, it } from 'vitest';

import { createIpHasher } from '#src/common/crypto/index.js';
import { createAdminUser } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

import { createAuditLog, type AuditEntry } from './audit-log.js';
import { REMOVED } from './remove-secrets.js';

const database = useTestDatabase();
const hashIp = createIpHasher('ab'.repeat(32));

function entry(adminUserId: string, overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    adminUserId,
    action: 'auth.logout',
    entityType: 'admin_user',
    entityId: adminUserId,
    summary: 'Test entry',
    context: { ip: '203.0.113.7', userAgent: 'Vitest', requestId: 'req-audit-1' },
    ...overrides,
  };
}

async function entriesOf(adminUserId: string) {
  return database.client.auditLog.findMany({ where: { adminUserId } });
}

describe('audit log', () => {
  it('is saved together with the change it belongs to', async () => {
    const audit = createAuditLog({ database: database.client, hashIp });
    const admin = await createAdminUser(database.client);

    await runInTransaction(database.client, async (transaction) => {
      await transaction.adminUser.update({ where: { id: admin.id }, data: { displayName: 'New' } });
      await audit.record(entry(admin.id), transaction);
    });

    const [saved] = await entriesOf(admin.id);
    expect(saved).toMatchObject({
      action: 'auth.logout',
      entityType: 'admin_user',
      entityId: admin.id,
      summary: 'Test entry',
      userAgent: 'Vitest',
      requestId: 'req-audit-1',
      ipHash: hashIp('203.0.113.7'),
    });
    expect(saved?.ipHash).not.toContain('203.0.113.7');
  });

  it('is undone together with the change when the transaction fails', async () => {
    const audit = createAuditLog({ database: database.client, hashIp });
    const admin = await createAdminUser(database.client);

    await expect(
      runInTransaction(database.client, async (transaction) => {
        await transaction.adminUser.update({
          where: { id: admin.id },
          data: { displayName: 'New' },
        });
        await audit.record(entry(admin.id), transaction);
        throw new Error('the change fails after the entry was written');
      }),
    ).rejects.toThrow('the change fails');

    expect(await entriesOf(admin.id)).toEqual([]);
    const unchanged = await database.client.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
    });
    expect(unchanged.displayName).not.toBe('New');
  });

  it('never stores password, token or secret values in details', async () => {
    const audit = createAuditLog({ database: database.client, hashIp });
    const admin = await createAdminUser(database.client);

    await audit.record(
      entry(admin.id, {
        details: {
          before: { displayName: 'Old', password: 'plain-password-1' },
          after: { displayName: 'New', inviteToken: 'tok-123', totpSecret: 'JBSWY3DP' },
          secret: 'top-secret',
        },
      }),
    );

    const [saved] = await entriesOf(admin.id);
    expect(saved?.details).toEqual({
      before: { displayName: 'Old', password: REMOVED },
      after: { displayName: 'New', inviteToken: REMOVED, totpSecret: REMOVED },
      secret: REMOVED,
    });
    const stored = JSON.stringify(saved);
    for (const value of ['plain-password-1', 'tok-123', 'JBSWY3DP', 'top-secret']) {
      expect(stored).not.toContain(value);
    }
  });

  it('leaves the request fields empty for work the system does on its own', async () => {
    const audit = createAuditLog({ database: database.client, hashIp });
    const admin = await createAdminUser(database.client);

    const { context: _context, ...withoutContext } = entry(admin.id);
    await audit.record(withoutContext);

    const [saved] = await entriesOf(admin.id);
    expect(saved).toMatchObject({ ipHash: null, userAgent: null, requestId: null, details: null });
  });
});
