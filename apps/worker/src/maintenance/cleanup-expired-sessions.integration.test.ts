import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { cleanupExpiredSessionsJob } from './cleanup-expired-sessions.job.js';

const database = useTestDatabase();
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-05T03:00:00Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

/** What one run reported deleting. */
interface Deleted {
  sessions: unknown;
  tokens: unknown;
  playerSessions: unknown;
  playerTokens: unknown;
  submissionTokens: unknown;
}

/** Run the job once; returns how many sessions and tokens of each kind it reported deleting. */
async function run(): Promise<Deleted> {
  const captured = captureLogger();
  await cleanupExpiredSessionsJob.run(
    {
      id: '1',
      name: 'cleanup-expired-sessions',
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    {
      logger: captured.logger,
      database: database.client,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website: null,
      now: () => NOW,
    },
    new AbortController().signal,
  );
  const summary = captured.lines.find((line) => line.msg === 'old sessions and tokens deleted');
  return {
    sessions: summary?.sessions,
    tokens: summary?.tokens,
    playerSessions: summary?.playerSessions,
    playerTokens: summary?.playerTokens,
    submissionTokens: summary?.submissionTokens,
  };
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
        session('just-inside-retention', daysAgo(29), daysAgo(29)),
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
        {
          adminUserId: admin.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: 'used-recently',
          expiresAt: daysAgo(10),
          usedAt: daysAgo(10),
        },
      ],
    });

    const nothing = { playerSessions: 0, playerTokens: 0, submissionTokens: 0 };
    expect(await run()).toEqual({ sessions: 2, tokens: 2, ...nothing });
    expect(await run()).toEqual({ sessions: 0, tokens: 0, ...nothing });

    const sessions = await database.client.adminSession.findMany({ select: { tokenHash: true } });
    expect(sessions.map((row) => row.tokenHash).sort()).toEqual([
      'just-inside-retention',
      'open',
      'recent-expired',
    ]);
    const tokens = await database.client.adminAuthToken.findMany({ select: { tokenHash: true } });
    expect(tokens.map((row) => row.tokenHash).sort()).toEqual(['still-valid', 'used-recently']);
  });

  it('deletes ended player sessions and finished player and developer tokens the same way (P7-BE-12)', async () => {
    const player = await database.client.playerUser.create({
      data: { email: 'retention-player@example.com', passwordHash: 'x', displayName: 'Player' },
    });
    const session = (tokenHash: string, expiresAt: Date, revokedAt: Date | null) => ({
      playerUserId: player.id,
      tokenHash,
      csrfTokenHash: `${tokenHash}-csrf`,
      lastSeenAt: daysAgo(40),
      expiresAt,
      revokedAt,
    });
    await database.client.playerSession.createMany({
      data: [
        session('player-old-expired', daysAgo(31), null),
        session('player-old-revoked', daysAgo(-1), daysAgo(45)),
        session('player-recent-expired', daysAgo(5), null),
        session('player-open', daysAgo(-10), null),
      ],
    });
    await database.client.playerAuthToken.createMany({
      data: [
        {
          playerUserId: player.id,
          purpose: 'EMAIL_VERIFY',
          tokenHash: 'player-used-long-ago',
          expiresAt: daysAgo(-1),
          usedAt: daysAgo(31),
        },
        {
          playerUserId: player.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: 'player-still-valid',
          expiresAt: daysAgo(-1),
        },
      ],
    });
    const developer = await database.client.developer.create({
      data: { name: 'Retention Games', email: 'retention-developer@example.com' },
    });
    const submission = await database.client.gameSubmission.create({
      data: {
        developerId: developer.id,
        gameTitle: 'Retention Run',
        description: 'A game whose tokens get old.',
        gameType: 'HTML5',
        hasDistributionRights: true,
        acceptedTermsAt: daysAgo(200),
        acceptedTermsVersion: 'developer-terms@r1',
        idempotencyKey: randomUUID(),
        status: 'PENDING_REVIEW',
      },
    });
    await database.client.submissionToken.createMany({
      data: [
        {
          submissionId: submission.id,
          purpose: 'EMAIL_VERIFY',
          tokenHash: 'developer-expired-long-ago',
          expiresAt: daysAgo(40),
        },
        {
          submissionId: submission.id,
          purpose: 'UPLOAD',
          tokenHash: 'developer-used-long-ago',
          expiresAt: daysAgo(35),
          usedAt: daysAgo(36),
        },
        {
          // A status link lasts 180 days and is never marked used: kept while it works.
          submissionId: submission.id,
          purpose: 'STATUS',
          tokenHash: 'developer-status-link',
          expiresAt: daysAgo(-150),
        },
      ],
    });

    const nothing = { sessions: 0, tokens: 0 };
    expect(await run()).toEqual({
      ...nothing,
      playerSessions: 2,
      playerTokens: 1,
      submissionTokens: 2,
    });
    expect(await run()).toEqual({
      ...nothing,
      playerSessions: 0,
      playerTokens: 0,
      submissionTokens: 0,
    });

    const sessions = await database.client.playerSession.findMany({ select: { tokenHash: true } });
    expect(sessions.map((row) => row.tokenHash).sort()).toEqual([
      'player-open',
      'player-recent-expired',
    ]);
    const playerTokens = await database.client.playerAuthToken.findMany({
      select: { tokenHash: true },
    });
    expect(playerTokens.map((row) => row.tokenHash)).toEqual(['player-still-valid']);
    const submissionTokens = await database.client.submissionToken.findMany({
      select: { tokenHash: true },
    });
    expect(submissionTokens.map((row) => row.tokenHash)).toEqual(['developer-status-link']);
    // The records the tokens belonged to stay.
    expect(await database.client.playerUser.count()).toBe(1);
    expect(await database.client.gameSubmission.count()).toBe(1);
  });
});
