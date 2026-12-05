import { describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import { captureEmails, captureLogger } from '#test/helpers/test-worker.js';

import { cleanupExpiredSessionsJob } from './cleanup-expired-sessions.job.js';

const database = useTestDatabase();
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-05T03:00:00Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

async function run(): Promise<void> {
  await cleanupExpiredSessionsJob.run(
    {
      id: '1',
      name: 'cleanup-expired-sessions',
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    {
      logger: captureLogger().logger,
      database: database.client,
      email: captureEmails().transport,
      now: () => NOW,
    },
    new AbortController().signal,
  );
}

describe('cleanup-expired-sessions', () => {
  it('deletes sessions and tokens that ended over 30 days ago and keeps the rest; a second run changes nothing', async () => {
    const admin = await database.client.adminUser.create({
      data: { email: 'cleanup@example.com', displayName: 'Cleanup' },
    });
    const session = (tokenHash: string, expiresAt: Date, revokedAt: Date | null) => ({
      adminUserId: admin.id,
      tokenHash,
      csrfTokenHash: `${tokenHash}-csrf`,
      state: 'ACTIVE' as const,
      lastSeenAt: daysAgo(40),
      expiresAt,
      revokedAt,
    });
    await database.client.adminSession.createMany({
      data: [
        session('old-expired', daysAgo(31), null),
        session('old-revoked', daysAgo(-1), daysAgo(45)),
        session('recent-expired', daysAgo(5), null),
        session('open', daysAgo(-1), null),
      ],
    });
    await database.client.adminAuthToken.createMany({
      data: [
        {
          adminUserId: admin.id,
          purpose: 'INVITE',
          tokenHash: 'used-long-ago',
          expiresAt: daysAgo(-1),
          usedAt: daysAgo(60),
        },
        {
          adminUserId: admin.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: 'expired-long-ago',
          expiresAt: daysAgo(31),
        },
        {
          adminUserId: admin.id,
          purpose: 'INVITE',
          tokenHash: 'still-valid',
          expiresAt: daysAgo(-2),
        },
      ],
    });

    await run();
    await run();

    const sessions = await database.client.adminSession.findMany({ select: { tokenHash: true } });
    expect(sessions.map((row) => row.tokenHash).sort()).toEqual(['open', 'recent-expired']);
    const tokens = await database.client.adminAuthToken.findMany({ select: { tokenHash: true } });
    expect(tokens.map((row) => row.tokenHash)).toEqual(['still-valid']);
  });
});
